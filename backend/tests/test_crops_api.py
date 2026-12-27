"""The crop map endpoints, on the real satellite fields."""

from math import ceil

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.stages import STAGES

client = TestClient(app)
ONE_PIXEL = 0.0001  # degrees, about 10 m


@pytest.fixture(scope="module")
def crops() -> dict:
    return client.get("/api/crops").json()


def test_every_field_has_one_stage_per_image(crops):
    assert len(crops["images"]) == 10
    assert len(crops["fields"]) > 1000
    for field in crops["fields"]:
        assert len(field["stages"]) == len(crops["images"])
        assert set(field["stages"]) <= set(STAGES)


def test_fields_lie_inside_the_photo(crops):
    (south, west), (north, east) = crops["corners"]
    for field in crops["fields"]:
        for lat, lon in field["outline"]:
            assert south - ONE_PIXEL <= lat <= north + ONE_PIXEL
            assert west - ONE_PIXEL <= lon <= east + ONE_PIXEL


def test_stage_hectares_add_up_to_all_fields_on_every_date(crops):
    total = sum(field["hectares"] for field in crops["fields"])
    for image in crops["images"]:
        assert sum(image["hectares"].values()) == pytest.approx(total, abs=0.5)


def test_only_the_hazy_image_is_marked(crops):
    assert [image["date"] for image in crops["images"] if image["hazy"]] == ["2026-12-22"]


def test_field_history_agrees_with_the_map(crops):
    field = crops["fields"][100]
    detail = client.get(f"/api/crops/fields/{field['id']}").json()
    assert [step["stage"] for step in detail["history"]] == field["stages"]
    assert all(-1 <= step["ndvi"] <= 1 for step in detail["history"])


def test_every_photo_opens(crops):
    for image in crops["images"]:
        reply = client.get(image["photo"])
        assert reply.status_code == 200
        assert reply.headers["content-type"] == "image/jpeg"
        assert reply.content[:2] == b"\xff\xd8"  # how every JPEG starts


@pytest.mark.parametrize("path", [
    "/api/crops/fields/F9999", "/api/crops/photos/2026-01-01.jpg", "/api/crops/photos/..%2Fimages.jpg",
])
def test_unknown_fields_and_photos_give_404(path):
    assert client.get(path).status_code == 404


def test_the_map_data_is_sent_compressed():
    reply = client.get("/api/crops", headers={"Accept-Encoding": "gzip"})
    assert reply.headers["content-encoding"] == "gzip"


def test_the_harvest_check_is_sent_with_the_map(crops):
    rows = crops["harvest_check"]
    assert rows and all(0 <= row["marked_cut"] <= row["marked"] <= row["standing"] for row in rows)


def test_supply_and_buyer_room_are_sent_with_the_map(crops):
    assert crops["buyer_t_per_day"] == 48
    assert all(row["low_t"] <= row["likely_t"] <= row["high_t"] for row in crops["supply"])
    assert all(row["capacity_t"] == 48 * row["days"] for row in crops["supply"])


def test_the_page_can_tell_when_the_pickup_list_is_full(crops):
    """Without this the page took one field too many, and the whole plan was replaced by an error."""
    limits = crops["pickup_limits"]
    date = "2026-11-07"
    image = [i["date"] for i in crops["images"]].index(date)
    cut = sorted((f for f in crops["fields"] if f["stages"][image] == "harvested"), key=lambda f: -f["hectares"])

    def count(field):  # the sum the page does
        return ceil(round(field["hectares"] * limits["loaded_kg_per_ha"]) / limits["max_load_kg"])

    chosen = []
    while sum(map(count, chosen)) <= limits["max_loads"]:
        chosen.append(cut[len(chosen)])

    def plan(fields):
        asks = [{"field": f["id"], "confirmed": True, "first_block": 1, "last_block": 4} for f in fields]
        return client.post("/api/pickups/plan", json={"date": date, "requests": asks})

    assert plan(chosen).status_code == 422
    accepted = plan(chosen[:-1])
    assert accepted.status_code == 200
    assert len(accepted.json()["day"]["lots"]) == sum(map(count, chosen[:-1]))

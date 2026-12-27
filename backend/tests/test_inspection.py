"""The inspection hold: the rule itself, then what it does to a truck plan."""

import csv
import io

import pytest
from fastapi.testclient import TestClient

from app.inspection import check
from app.main import app
from app.stages import load_season, season_stages

client = TestClient(app)
DATE = "2026-10-28"


def test_small_order_needs_nothing():
    assert check(9_035, 2.0, 2.0, None).status == "not needed"  # worked example: 9 t, INR 21,684


def test_heavy_order_waits_until_recorded():
    found = check(11_294, 2.5, 2.5, None)  # the same field corrected to 2.5 ha
    assert (found.status, found.value_inr) == ("waiting", 27_106)
    assert check(11_294, 2.5, 2.5, "passed").status == "passed"


def test_area_far_from_the_outline_is_conflicting_evidence():
    assert check(3_000, 1.0, 1.3, None).status == "waiting"
    assert check(3_000, 1.0, 1.2, None).status == "not needed"


def test_a_failed_small_order_is_still_blocked():
    assert check(1_000, 1.0, 1.0, "failed").status == "failed"


def test_an_unknown_record_is_refused():
    with pytest.raises(ValueError):
        check(1_000, 1.0, 1.0, "maybe")


def maturing(smallest: float, largest: float) -> str:
    season, stages = load_season(), season_stages()
    image = season.dates.index(DATE)
    return next(f.id for f in season.fields if stages[f.id][image] == "maturing" and smallest <= f.hectares <= largest)


BIG, SMALL = maturing(4, 5), maturing(0.5, 1)


def post(path: str = "plan", window=(1, 4), **big):
    requests = [
        {"field": field, "confirmed": True, "first_block": window[0], "last_block": window[1], **extra}
        for field, extra in ((BIG, big), (SMALL, {}))
    ]
    return client.post(f"/api/pickups/{path}", json={"date": DATE, "requests": requests})


def sheet_fields(**big) -> set[str]:
    rows = csv.DictReader(io.StringIO(post("tripsheet", **big).text))
    return {row["load"].split("-")[0] for row in rows}


def test_waiting_order_holds_every_one_of_its_loads_and_is_not_on_the_trip_sheet():
    body = post().json()
    loads = [t for t in body["plan"]["trips"] if t["lot"].startswith(BIG)]
    assert len(loads) > 1 and all(t["held"] for t in loads)  # split, yet judged as one order
    assert not any(t["held"] for t in body["plan"]["trips"] if t["lot"] == SMALL)
    assert body["plan"]["held_t"] == pytest.approx(sum(t["tonnes"] for t in loads))
    assert sheet_fields() == {SMALL}


def test_passing_releases_the_loads():
    assert post(inspection="passed").json()["plan"]["held_t"] == 0
    assert sheet_fields(inspection="passed") == {BIG, SMALL}


def test_failing_takes_the_field_off_the_plan_with_the_reason():
    body = post(inspection="failed").json()
    assert {t["lot"] for t in body["plan"]["trips"]} == {SMALL}
    assert body["left"] and all(item["reason"] == "it failed inspection" for item in body["left"])


def test_a_release_shortens_the_pickup_window():
    trips = post(inspection="passed", release_until=2).json()["plan"]["trips"]
    assert all(t["block"] <= 2 for t in trips if t["lot"].startswith(BIG))


def test_a_release_that_ends_before_the_window_is_refused():
    reply = post(window=(3, 4), inspection="passed", release_until=2)
    assert reply.status_code == 422 and "release ends" in reply.json()["detail"]


def test_if_every_order_fails_the_plan_is_empty():
    request = {"field": SMALL, "confirmed": True, "first_block": 1, "last_block": 4, "inspection": "failed"}
    body = client.post("/api/pickups/plan", json={"date": DATE, "requests": [request]}).json()
    assert body["plan"]["trips"] == [] and len(body["left"]) == 1

"""Scheduling of confirmed fields, through the API, on the real satellite fields."""

import csv
import io
from dataclasses import replace

from fastapi.testclient import TestClient

from app.main import app
from app.models import Lot, Place
from app.pickup_plan import pickup_day, schedule, why_left
from app.stages import load_season, season_stages

client = TestClient(app)
DATE = "2026-10-28"


def maturing(count: int, smallest: float = 0.5, largest: float = 1.5) -> list[str]:
    season, stages = load_season(), season_stages()
    image = season.dates.index(DATE)
    return [f.id for f in season.fields if stages[f.id][image] == "maturing" and smallest <= f.hectares <= largest][:count]


def post(fields, first=1, last=4, confirmed=True):
    requests = [{"field": f, "confirmed": confirmed, "first_block": first, "last_block": last} for f in fields]
    return client.post("/api/pickups/plan", json={"date": DATE, "requests": requests})


def test_three_fields_all_get_a_truck():
    body = post(maturing(3)).json()
    assert body["left"] == []
    assert body["plan"]["uncollected_t"] == 0
    assert {t["lot"].split("-")[0] for t in body["plan"]["trips"]} == set(maturing(3))


def test_one_block_has_only_three_trucks():
    body = post(maturing(6), first=1, last=1).json()
    assert len(body["plan"]["trips"]) <= 3
    assert len(body["plan"]["trips"]) + len(body["left"]) == len(body["day"]["lots"])
    assert body["left"] and all("truck" in item["reason"] for item in body["left"])


def test_unconfirmed_field_is_refused_with_the_reason():
    reply = post(maturing(1), confirmed=False)
    assert reply.status_code == 422
    assert "not confirmed" in reply.json()["detail"]


def test_buyer_full_is_given_as_the_reason():
    lots = tuple(Lot(f"L{n}", "x", 6000, 1, 4, Place(30.3, 75.8)) for n in range(1, 4))
    day = pickup_day(lots)
    bio, board = day.buyers
    tiny = replace(day, buyers=(replace(bio, capacity_kg=6000), replace(board, capacity_kg=0)))
    plan = schedule(tiny)
    [left, _] = [lot for lot in lots if lot.id not in {t.lot_id for t in plan.trips}]
    assert why_left(tiny, plan, left) == "no buyer has room left for it"


def test_trip_sheet_lists_the_same_trips_with_field_positions():
    fields = maturing(3)
    requests = [{"field": f, "confirmed": True, "first_block": 1, "last_block": 4} for f in fields]
    body = {"date": DATE, "requests": requests}
    plan = client.post("/api/pickups/plan", json=body).json()
    reply = client.post("/api/pickups/tripsheet", json=body)
    assert reply.headers["content-type"].startswith("text/csv")
    assert f"trip-sheet-{DATE}.csv" in reply.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(reply.text)))
    assert [(r["load"], r["truck"], int(r["block"])) for r in rows] == [
        (t["lot"], t["truck"], t["block"]) for t in plan["plan"]["trips"]
    ]
    assert all(30 < float(r["latitude"]) < 31 and 75 < float(r["longitude"]) < 76 for r in rows)


def test_trip_sheet_refuses_an_unconfirmed_field():
    request = {"field": maturing(1)[0], "confirmed": False, "first_block": 1, "last_block": 4}
    assert client.post("/api/pickups/tripsheet", json={"date": DATE, "requests": [request]}).status_code == 422

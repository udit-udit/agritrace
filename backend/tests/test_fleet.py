"""Balers for hire: distance, price and free time."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.fleet import MACHINES, TOWNS, bookings, quotes
from app.main import app

client = TestClient(app)
TODAY = date(2026, 12, 27)


def test_bookings_never_overlap_and_stay_the_same_for_a_date():
    for machine in MACHINES:
        for n in range(30):
            day = TODAY + timedelta(days=n)
            blocks = [block for booking in bookings(machine, day) for block in booking["blocks"]]
            assert len(blocks) == len(set(blocks)) and set(blocks) <= {1, 2, 3, 4}
            assert bookings(machine, day) == bookings(machine, day)


def test_the_price_is_the_work_and_the_drive_and_the_cheapest_comes_first():
    rows = quotes(TOWNS["Sunam"], 2, TODAY)
    assert [row["total_inr"] for row in rows] == sorted(row["total_inr"] for row in rows)
    near = next(row for row in rows if row["id"] == "B2")
    assert (near["km"], near["drive_inr"]) == (0, 0)
    assert near["total_inr"] == near["work_inr"] == round(8.824 / 4 * 1400)


def test_the_first_free_time_is_free_and_long_enough():
    for hectares in (1, 2, 5):
        for row in quotes(TOWNS["Dirba"], hectares, TODAY):
            free = row["first_free"]
            if free is None:
                continue
            needed = set(range(free["block"], free["block"] + row["blocks"]))
            day = next(day for day in row["week"] if day["date"] == free["date"])
            assert max(needed) <= 4
            assert needed.isdisjoint(block for booking in day["bookings"] for block in booking["blocks"])


def test_a_job_too_long_for_one_day_has_no_free_time():
    assert all(row["first_free"] is None for row in quotes(TOWNS["Dirba"], 40, TODAY) if row["blocks"] > 4)


def test_the_api_lists_every_baler_for_a_place():
    body = client.get("/api/balers?lat=30.2458&lon=75.8421&hectares=2").json()
    assert len(body["machines"]) == len(MACHINES) and all(len(m["week"]) == 7 for m in body["machines"])
    assert client.get("/api/balers?lat=95&lon=75&hectares=2").status_code == 422

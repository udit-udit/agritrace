"""The saved 100-farm results, and that the days they came from are what they say."""

from fastapi.testclient import TestClient

from app.large_day import FARMS, TRUCKS, large_day
from app.main import app

client = TestClient(app)


def test_a_large_day_has_the_stated_size_and_repeats():
    day = large_day(1)
    assert (len(day.lots), len(day.trucks)) == (FARMS, TRUCKS)
    assert large_day(1) == day != large_day(2)


def test_saved_results_match_the_days_and_are_served():
    large = client.get("/api/large-day").json()
    assert large["farms"] == FARMS and len(large["days"]) == 5
    assert all(row["asked_t"] == large_day(row["day"]).requested_kg / 1000 for row in large["days"])
    assert all(row["optimised"]["left_t"] <= row["deadline"]["left_t"] for row in large["days"])

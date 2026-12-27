"""Bad-day figures, checked by hand where possible."""

from fastapi.testclient import TestClient

from app.fragility import SCENARIOS, draws, risk, summary
from app.main import app
from app.models import Plan
from app.planner import optimise
from app.scenarios import five_farms

client = TestClient(app)


def test_the_worked_example():
    average, worst = summary([0, 0, 0, 0, 0, 0, 2, 3, 6, 9])
    assert (average, worst) == (2.0, 7.5)


def test_the_days_are_the_same_every_time_and_close_to_the_assumed_chances():
    trucks, lots, blocks = ("T1",), ("a", "b"), (1, 2)
    days = draws(trucks, lots, blocks)
    draws.cache_clear()
    assert draws(trucks, lots, blocks) == days and len(days) == SCENARIOS
    assert 0.07 < sum(bool(broken) for broken, _, _ in days) / SCENARIOS < 0.13
    assert 0.02 < sum(1 in rain for _, _, rain in days) / SCENARIOS < 0.08


def test_a_plan_with_no_trips_loses_everything_and_nothing_can_fail():
    day = five_farms()
    result = risk(day, Plan("none", day.requested_kg, ()))
    assert result == {"average_t": 24.0, "worst_fifth_t": 24.0, "hurt_pct": 0}


def test_bad_days_never_leave_less_than_the_plan_itself():
    day = five_farms()
    plan = optimise(day)
    result = risk(day, plan)
    assert plan.missed_kg / 1000 <= result["average_t"] <= result["worst_fifth_t"] <= 24
    assert 0 < result["hurt_pct"] < 100


def test_risk_is_served_with_each_plan():
    body = client.get("/api/days/sangrur/comparison").json()
    assert body["optimised"]["risk"]["days"] == SCENARIOS

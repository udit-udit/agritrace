"""Priorities and locks may shape a plan but never break a limit."""

import pytest
from fastapi.testclient import TestClient

from app.checker import find_lock_problems, find_problems
from app.dispatch import Lock, Refused, plan_with
from app.main import app
from app.planner import optimise
from app.scenarios import five_farms, sangrur_day

client = TestClient(app)


def test_a_priority_farm_is_collected_even_if_the_total_suffers():
    day = sangrur_day()
    free = optimise(day)
    left = [lot.id for lot in day.lots if lot.id not in {t.lot_id for t in free.trips}]
    plan = plan_with(day, frozenset(left), ())
    assert set(left) <= {t.lot_id for t in plan.trips}
    assert plan.missed_kg >= free.missed_kg and find_problems(day, plan) == []


def test_a_lock_is_kept_and_the_rest_is_planned_around_it():
    day = five_farms()
    plan = plan_with(day, frozenset(), (Lock("A", "S", 3, "farmer away until then"),))
    assert find_lock_problems(plan, (("A", "S", 3),)) == [] and find_problems(day, plan) == []
    assert any("does not do that" in p for p in find_lock_problems(plan, (("A", "L", 1),)))


@pytest.mark.parametrize("locks, reason", [
    ((Lock("Z", "L", 1, "x"),), "No lot"),
    ((Lock("A", "Q", 1, "x"),), "No truck"),
    ((Lock("A", "L", 1, " "),), "why it is locked"),
    ((Lock("B", "L", 2, "x"),), "blocks 1 to 1"),
    ((Lock("B", "S", 1, "x"),), "S carries 4 t"),
    ((Lock("A", "L", 1, "x"), Lock("B", "L", 1, "x")), "cannot take both"),
    ((Lock("A", "L", 1, "x"), Lock("A", "S", 2, "x")), "locked twice"),
])
def test_impossible_locks_are_refused_in_plain_words(locks, reason):
    with pytest.raises(Refused, match=reason):
        plan_with(five_farms(), frozenset(), locks)


def test_locks_a_buyer_has_no_room_for_are_refused():
    from dataclasses import replace

    day = five_farms()
    day = replace(day, buyers=(replace(day.buyers[0], capacity_kg=4000),))
    with pytest.raises(Refused, match="do not have room"):
        plan_with(day, frozenset(), (Lock("A", "L", 1, "x"), Lock("C", "S", 1, "x")))


def test_the_api_shows_both_plans():
    reply = client.post("/api/days/sangrur/dispatch", json={"priority": ["S12"]}).json()
    assert "S12" not in reply["controlled"]["uncollected_lots"]
    bad = client.post("/api/days/sangrur/dispatch", json={"locks": [{"lot": "S03", "truck": "T1", "block": 2, "reason": "x"}]})
    assert bad.status_code == 422 and "blocks 1 to 1" in bad.json()["detail"]

from dataclasses import replace
from itertools import product

import pytest

from app.baseline import nearest_first
from app.planner import most_collectable_kg, optimise, possible_trips
from app.scenarios import five_farms, sangrur_day


def best_by_trying_everything(day):
    """Check the solver without using it: score every legal five-farm plan."""
    per_lot = [[None] + [t for t in possible_trips(day) if t.lot_id == lot.id] for lot in day.lots]
    scores = []
    for choice in product(*per_lot):
        trips = [t for t in choice if t]
        if len({(t.truck_id, t.block) for t in trips}) < len(trips):
            continue
        if sum(t.mass_kg for t in trips) > day.buyers[0].capacity_kg:
            continue
        missed = day.requested_kg - sum(t.mass_kg for t in trips)
        scores.append((missed, sum(t.distance_m for t in trips), sum(t.block for t in trips)))
    return min(scores)


def score(plan):
    return plan.missed_kg, plan.distance_m, sum(t.block for t in plan.trips)


def test_five_farms_collects_everything_in_60_km():
    plan = optimise(five_farms())
    assert (plan.missed_kg, plan.distance_m) == (0, 60_000)
    assert plan.proven_best


@pytest.mark.parametrize("depot_kg", [24_000, 14_000, 5_000])
def test_solver_matches_trying_every_plan(depot_kg):
    day = five_farms()
    day = replace(day, buyers=(replace(day.buyers[0], capacity_kg=depot_kg),))
    assert score(optimise(day)) == best_by_trying_everything(day)


def test_sangrur_beats_the_manual_schedule_within_the_buyer_limit():
    day = sangrur_day()
    plan = optimise(day)
    assert plan.missed_kg < nearest_first(day).missed_kg
    # Buyers accept 1.8 t less than requested, and the smallest whole lot is 2.5 t.
    assert day.requested_kg - most_collectable_kg(day) == 2_500
    assert plan.missed_kg == 2_500
    assert plan.proven_best


def test_tied_plans_do_not_depend_on_how_the_solver_searches():
    # Different seeds stand in for different computers, which find tied plans in another order.
    plans = [optimise(sangrur_day(), seed=seed) for seed in range(1, 9)]
    assert all(plan == plans[0] for plan in plans)


def test_no_trucks_means_nothing_is_collected():
    plan = optimise(replace(five_farms(), trucks=()))
    assert plan.trips == ()
    assert plan.missed_kg == 24_000

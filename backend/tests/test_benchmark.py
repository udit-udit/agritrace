from dataclasses import replace
from itertools import product

import pytest

from app.benchmark import measure, summarise
from app.buyers import buyer_results
from app.checker import find_problems
from app.models import Plan
from app.planner import optimise, possible_trips
from app.random_days import random_day


def row(manual_kg, deadline_kg, optimised_kg, optimised_m=10_000):
    return {
        "lots": 2, "requested_kg": 10_000, "manual_missed_kg": manual_kg,
        "deadline_missed_kg": deadline_kg, "optimised_missed_kg": optimised_kg,
        "manual_m": 10_000, "deadline_m": 10_000, "optimised_m": optimised_m, "proven_best": True, "problems": 0, "solve_seconds": 0.1,
        "buyers": 2, "buyers_capacity_kg": 10_000, "manual_orders_met": 1, "deadline_orders_met": 1, "optimised_orders_met": 2,
        "manual_short_kg": 500, "deadline_short_kg": 500, "optimised_short_kg": 0,
    }  # fmt: skip


def score(day, plan):
    """The optimiser's four goals, in order."""
    short = sum(buyer.short_kg for buyer in buyer_results(day, plan))
    return plan.missed_kg, short, plan.distance_m, sum(t.block for t in plan.trips)


def test_summary_matches_a_hand_calculation():
    result = summarise([row(4000, 2000, 1000), row(2000, 2000, 2000, optimised_m=7000), row(0, 1000, 1000)])
    gain = result["gain_over_manual"]
    assert (gain["days_less_missed"], gain["days_equal_missed"], gain["days_more_missed"]) == (1, 1, 1)
    assert gain["mean_t"] == 0.67  # (3 + 0 - 1) / 3
    assert gain["worst_day_t"] == -1
    assert gain["mean_extra_km"] == -1  # (0 - 3 + 0) / 3
    assert result["gain_over_deadline"]["mean_t"] == 0.33  # (1 + 0 + 0) / 3
    assert result["manual"]["missed_share_pct"] == 20.0  # 6 t of 30 t
    assert result["manual"]["km_per_tonne"] == 1.25  # 30 km for 24 t
    assert result["manual"]["buyer_orders_met_pct"] == 50.0
    assert result["optimised"]["buyer_orders_met_pct"] == 100.0
    assert result["manual"]["buyer_capacity_used_pct"] == 80.0  # 24 t of 30 t


def test_same_seed_gives_the_same_day():
    assert random_day(3) == random_day(3)
    assert random_day(3) != random_day(4)


@pytest.mark.parametrize("seed", range(1, 101))
def test_every_random_lot_could_be_collected_alone(seed):
    day = random_day(seed)
    assert {trip.lot_id for trip in possible_trips(day)} == {lot.id for lot in day.lots}


def test_measured_day_passes_the_checker():
    result = measure(5)
    assert result["problems"] == 0
    assert result["optimised_missed_kg"] <= result["manual_missed_kg"]


@pytest.mark.parametrize("seed", range(1, 21))
def test_solver_matches_trying_every_plan_on_small_random_days(seed):
    day = random_day(seed)
    lots = day.lots[:4]
    # Tight buyers, so the solver must also decide who gets what.
    buyers = tuple(replace(buyer, capacity_kg=6000, minimum_kg=4000) for buyer in day.buyers[:2])
    day = replace(day, lots=lots, trucks=day.trucks[:2], buyers=buyers)
    choices = [[None] + [t for t in possible_trips(day) if t.lot_id == lot.id] for lot in lots]
    best = min(
        score(day, plan)
        for choice in product(*choices)
        for plan in [Plan("Try", day.requested_kg, tuple(t for t in choice if t))]
        if not find_problems(day, plan)
    )
    plan = optimise(day)
    assert score(day, plan) == best

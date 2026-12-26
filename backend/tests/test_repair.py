from dataclasses import replace
from itertools import product

import pytest

from app.buyers import buyer_results
from app.checker import find_problems
from app.models import Plan, Truck
from app.planner import optimise, possible_trips
from app.random_days import random_day
from app.repair import Breakdown, repair, rest_of_day
from app.scenarios import five_farms, sangrur_day

SPARE = Truck("SPARE", 6000, frozenset({1, 2, 3, 4}))


@pytest.fixture(scope="module")
def sangrur():
    day = sangrur_day()
    return day, optimise(day)


def test_t1_failing_in_block_3_matches_the_hand_calculation(sangrur):
    # Only T2 can carry S06, S08 and S10, and it has two trips left, so the
    # lightest (4.8 t) stays. S12 (2.5 t) has already closed.
    result = repair(*sangrur, Breakdown("T1", 3))
    assert result.do_nothing.missed_kg == 13_200
    assert result.repaired.missed_kg == 7_300
    later = {("S08", "BOARD"), ("S05", "BIO"), ("S06", "BIO"), ("S02", "BIO")}
    assert {(t.lot_id, t.buyer_id) for t in result.repaired.trips if t.block >= 3} == later
    morning = {(t.lot_id, t.buyer_id) for t in result.done}
    assert result.repaired.distance_m == sum(result.day.trip_m[pair] for pair in morning | later)
    assert result.repaired.proven_best
    assert {trip.lot_id for trip in result.lost} == {"S08", "S10"}
    assert (len(result.kept), len(result.promised)) == (1, 3)
    assert [b.short_kg for b in buyer_results(result.day, result.repaired)] == [0, 0]


def test_buyers_only_need_what_is_still_missing(sangrur):
    day, plan = sangrur
    done = tuple(trip for trip in plan.trips if trip.block < 3)
    bio, board = rest_of_day(day, done, 3).buyers
    assert (bio.capacity_kg, bio.minimum_kg) == (15_400, 7_400)
    assert (board.capacity_kg, board.minimum_kg) == (9_100, 4_100)


@pytest.mark.parametrize("truck_id, block", list(product(["T1", "T2", "T3"], [1, 2, 3, 4])))
def test_every_sangrur_breakdown_is_repaired_safely(sangrur, truck_id, block):
    day, plan = sangrur
    result = repair(day, plan, Breakdown(truck_id, block))
    assert find_problems(result.day, result.repaired) == []
    assert find_problems(result.day, result.do_nothing) == []
    assert set(result.done) == {t for t in result.repaired.trips if t.block < block}
    # Knowing in advance can only be better, and doing nothing can only be worse.
    hindsight = optimise(result.day)
    assert plan.missed_kg <= hindsight.missed_kg <= result.repaired.missed_kg <= result.do_nothing.missed_kg


def test_keeping_promises_does_not_cost_any_straw(sangrur):
    day, plan = sangrur
    result = repair(day, plan, Breakdown("T3", 1))
    without = optimise(rest_of_day(result.day, (), 1))
    assert result.repaired.missed_kg == without.missed_kg
    assert len(result.kept) == 6
    assert len(set(without.trips) & set(result.promised)) < 6


def test_a_spare_truck_brings_sangrur_back_to_the_morning_result(sangrur):
    day, plan = sangrur
    result = repair(day, plan, Breakdown("T1", 3), SPARE)
    assert result.repaired.missed_kg == plan.missed_kg
    assert find_problems(result.day, result.repaired) == []
    assert all(trip.block >= 3 for trip in result.repaired.trips if trip.truck_id == "SPARE")


def test_a_lot_too_heavy_for_the_other_truck_is_lost():
    day = five_farms()
    result = repair(day, optimise(day), Breakdown("L", 2))
    assert result.repaired.missed_kg == result.do_nothing.missed_kg == 6_000


@pytest.mark.parametrize("breakdown", [Breakdown("T9", 1), Breakdown("T1", 9)])
def test_unknown_truck_or_block_is_refused(sangrur, breakdown):
    with pytest.raises(ValueError):
        repair(*sangrur, breakdown)


@pytest.mark.parametrize("keep_farms", [False, True])
@pytest.mark.parametrize("seed", range(1, 16))
def test_repair_matches_trying_every_plan_on_small_random_days(seed, keep_farms):
    day = random_day(seed)
    buyers = tuple(replace(b, capacity_kg=8000, minimum_kg=4000) for b in day.buyers[:2])
    day = replace(day, lots=day.lots[:5], trucks=day.trucks[:2], buyers=buyers)
    result = repair(day, optimise(day), Breakdown(day.trucks[seed % 2].id, 2), keep_farms=keep_farms)
    must_collect = {trip.lot_id for trip in result.promised} if keep_farms else set()

    def score(plan):
        short = sum(b.short_kg for b in buyer_results(day, plan))
        broken = len(result.promised) - len(set(plan.trips) & set(result.promised))
        return plan.missed_kg, short, broken, plan.distance_m, sum(t.block for t in plan.trips)

    done_lots = {trip.lot_id for trip in result.done}
    later = [t for t in possible_trips(result.day) if t.block >= 2 and t.lot_id not in done_lots]
    choices = [[None] + [t for t in later if t.lot_id == lot.id] for lot in day.lots]
    plans = (
        Plan("Try", day.requested_kg, result.done + tuple(t for t in choice if t))
        for choice in product(*choices)
    )
    allowed = (
        plan
        for plan in plans
        if must_collect <= {trip.lot_id for trip in plan.trips} and not find_problems(result.day, plan)
    )
    assert score(result.repaired) == min(map(score, allowed))

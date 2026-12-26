"""Repairs broken on purpose. The checker must notice every one."""

from dataclasses import replace

import pytest

from app.checker import find_repair_problems
from app.models import Trip, Truck
from app.planner import optimise
from app.random_days import random_day
from app.repair import Breakdown, repair
from app.scenarios import sangrur_day

SPARE = Truck("SPARE", 6000, frozenset({1, 2, 3, 4}))


@pytest.fixture(scope="module")
def case():
    """Sangrur, with T1 lost from block 3."""
    day = sangrur_day()
    plan = optimise(day)
    return day, plan, repair(day, plan, Breakdown("T1", 3)).repaired


def problems(case, trips):
    day, plan, repaired = case
    return find_repair_problems(day, plan, replace(repaired, trips=tuple(trips)), "T1", 3)


def trip(day, lot_id, truck_id, buyer_id, block):
    mass = next(lot.mass_kg for lot in day.lots if lot.id == lot_id)
    return Trip(truck_id, lot_id, buyer_id, block, mass, day.trip_m[(lot_id, buyer_id)])


def test_good_repair_is_accepted(case):
    assert problems(case, case[2].trips) == []


def test_finished_trip_cannot_be_removed(case):
    trips = [t for t in case[2].trips if t.lot_id != "S09"]
    assert any("S09" in p and "removed from block 1, already finished" in p for p in problems(case, trips))


def test_finished_trip_cannot_move_to_later(case):
    trips = [replace(t, block=4, truck_id="T3") if t.lot_id == "S09" else t for t in case[2].trips]
    assert any("S09" in p and "already finished" in p for p in problems(case, trips))


def test_nothing_can_be_added_to_the_past(case):
    trips = case[2].trips + (trip(case[0], "S12", "T3", "BIO", 2),)
    assert any("S12" in p and "added to block 2" in p for p in problems(case, trips))


def test_failed_truck_cannot_be_used(case):
    trips = case[2].trips + (trip(case[0], "S10", "T1", "BOARD", 4),)
    assert "Block 4, truck T1, lot S10: truck has broken down" in problems(case, trips)


def test_finished_lot_cannot_be_collected_again(case):
    trips = [t for t in case[2].trips if (t.truck_id, t.block) != ("T2", 3)]
    trips.append(trip(case[0], "S07", "T2", "BIO", 3))
    assert "Lot S07 is collected 2 times" in problems(case, trips)


def test_earlier_deliveries_count_towards_the_buyer_limit(case):
    # BIO already has 12.6 t, so sending all four later lots there gives 31.6 t.
    day, _, repaired = case
    trips = [
        trip(day, t.lot_id, t.truck_id, "BIO", t.block) if t.block >= 3 else t for t in repaired.trips
    ]
    assert problems(case, trips) == ["Buyer BIO gets 31600 kg, limit is 28000 kg"]


def test_spare_truck_only_works_after_the_breakdown(case):
    day, plan, _ = case
    repaired = repair(day, plan, Breakdown("T1", 3), SPARE).repaired
    assert find_repair_problems(day, plan, repaired, "T1", 3, SPARE) == []
    early = replace(repaired, trips=repaired.trips + (trip(day, "S12", "SPARE", "BIO", 2),))
    found = find_repair_problems(day, plan, early, "T1", 3, SPARE)
    assert "Block 2, truck SPARE, lot S12: spare truck used before the breakdown" in found


@pytest.mark.parametrize("seed", range(1, 21))
def test_random_repairs_are_accepted(seed):
    day = random_day(seed)
    plan = optimise(day, seconds_per_goal=1)
    truck, block = day.trucks[seed % len(day.trucks)].id, day.blocks[seed % len(day.blocks)]
    repaired = repair(day, plan, Breakdown(truck, block), seconds_per_goal=1).repaired
    assert find_repair_problems(day, plan, repaired, truck, block) == []


def test_dropping_a_farm_is_only_a_problem_under_the_kinder_rule():
    # Losing T3 at the start: saving the most straw drops S09, which was on T1.
    day = sangrur_day()
    plan = optimise(day)
    most_straw = repair(day, plan, Breakdown("T3", 1)).repaired
    assert find_repair_problems(day, plan, most_straw, "T3", 1) == []
    found = find_repair_problems(day, plan, most_straw, "T3", 1, keep_farms=True)
    assert "Lot S09: dropped although truck T1 still works" in found
    kinder = repair(day, plan, Breakdown("T3", 1), keep_farms=True).repaired
    assert find_repair_problems(day, plan, kinder, "T3", 1, keep_farms=True) == []
    assert kinder.missed_kg >= most_straw.missed_kg

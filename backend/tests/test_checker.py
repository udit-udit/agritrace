from dataclasses import replace

import pytest

from app.baseline import deadline_first, nearest_first
from app.checker import find_problems
from app.models import Plan, Trip, Truck
from app.planner import optimise
from app.scenarios import five_farms, sangrur_day


def trip(lot, truck, block, kg, km, buyer="DEPOT"):
    return Trip(truck, lot, buyer, block, kg, km * 1000)


A1 = trip("A", "L", 1, 4000, 8)


@pytest.mark.parametrize("build", [five_farms, sangrur_day])
@pytest.mark.parametrize("method", [nearest_first, deadline_first, optimise])
def test_every_schedule_is_valid(build, method):
    day = build()
    assert find_problems(day, method(day)) == []


@pytest.mark.parametrize(
    "trips, expected",
    [
        ([trip("Z", "L", 1, 4000, 8)], "unknown lot"),
        ([trip("A", "X", 1, 4000, 8)], "unknown lot, truck"),
        ([trip("A", "L", 1, 4000, 8, "NOBODY")], "or buyer"),
        ([A1, trip("A", "L", 3, 4000, 8)], "Lot A is collected 2 times"),
        ([A1, trip("B", "L", 1, 6000, 14)], "Truck L has 2 trips in block 1"),
        ([trip("B", "L", 2, 6000, 14)], "outside pickup window 1-1"),
        ([trip("A", "L", 9, 4000, 8)], "not part of this day"),
        ([trip("B", "S", 1, 6000, 14)], "does not fit"),
        ([trip("D", "L", 2, 4000, 16)], "recorded mass"),
        ([trip("A", "L", 1, 4000, 5)], "recorded distance"),
    ],
)
def test_broken_plans_are_rejected(trips, expected):
    problems = find_problems(five_farms(), Plan("Broken", 24_000, tuple(trips)))
    assert any(expected in problem for problem in problems), problems


def test_truck_out_of_service_is_rejected():
    day = five_farms()
    day = replace(day, trucks=(Truck("L", 6000, frozenset({1})), day.trucks[1]))
    problems = find_problems(day, Plan("Broken", 24_000, (trip("D", "L", 2, 6000, 16),)))
    assert problems == ["Block 2, truck L, lot D: truck is not available"]


def test_overfilled_buyer_is_rejected():
    day = five_farms()
    plan = optimise(day)
    small = replace(day, buyers=(replace(day.buyers[0], capacity_kg=20_000),))
    assert find_problems(small, plan) == ["Buyer DEPOT gets 24000 kg, limit is 20000 kg"]


def test_wrong_requested_total_is_rejected():
    assert find_problems(five_farms(), Plan("Broken", 1, ())) == ["Requested total does not match the day"]

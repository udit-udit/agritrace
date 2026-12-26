from dataclasses import replace

from app.baseline import deadline_first, nearest_first
from app.models import Truck
from app.scenarios import five_farms, sangrur_day


def test_five_farms_matches_the_hand_calculation():
    plan = nearest_first(five_farms())
    assert [(t.block, t.truck_id, t.lot_id) for t in plan.trips] == [
        (1, "L", "A"),
        (1, "S", "C"),
        (2, "L", "E"),
        (3, "L", "D"),
    ]
    assert (plan.collected_kg, plan.missed_kg, plan.distance_m) == (18_000, 6_000, 46_000)


def test_sangrur_plan_respects_every_limit():
    day = sangrur_day()
    plan = nearest_first(day)
    lots = {lot.id: lot for lot in day.lots}
    trucks = {truck.id: truck for truck in day.trucks}

    assert plan.trips
    assert len({t.lot_id for t in plan.trips}) == len(plan.trips)
    assert len({(t.truck_id, t.block) for t in plan.trips}) == len(plan.trips)
    for trip in plan.trips:
        assert lots[trip.lot_id].is_open(trip.block)
        assert trip.mass_kg <= trucks[trip.truck_id].capacity_kg
    for buyer in day.buyers:
        assert sum(t.mass_kg for t in plan.trips if t.buyer_id == buyer.id) <= buyer.capacity_kg


def test_full_buyer_receives_nothing():
    day = sangrur_day()
    bio, board = day.buyers
    plan = nearest_first(replace(day, buyers=(replace(bio, capacity_kg=0, minimum_kg=0), board)))
    assert plan.trips
    assert {t.buyer_id for t in plan.trips} == {"BOARD"}


def test_unavailable_truck_is_not_used():
    day = five_farms()
    large, small = day.trucks
    plan = nearest_first(replace(day, trucks=(Truck("L", 6000, frozenset({1})), small)))
    assert all(t.block == 1 for t in plan.trips if t.truck_id == "L")


def test_deadline_first_takes_the_closing_window_before_the_nearest_farm():
    plan = deadline_first(five_farms())
    assert [(t.block, t.truck_id, t.lot_id) for t in plan.trips][:2] == [(1, "L", "B"), (1, "S", "C")]
    assert plan.missed_kg < nearest_first(five_farms()).missed_kg


def test_deadline_first_takes_the_bigger_lot_when_windows_close_together():
    day = sangrur_day()
    first = deadline_first(day).trips[0]
    assert (first.truck_id, first.lot_id) == ("T1", "S03")  # the only window closing in block 1
    second = deadline_first(day).trips[1]
    assert second.lot_id == "S01"  # 5.2 t, ahead of S07 and S12 which also close in block 2

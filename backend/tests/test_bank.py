"""The store fills and empties in order, and no plan may overfill it at any moment."""

from dataclasses import replace

from app.bank import CAPACITY_KG, ledger, room_by_block
from app.checker import find_problems
from app.models import Lot, Place
from app.pickup_plan import pickup_day, schedule, why_left


def lot(name: str, kg: int, first: int = 1, last: int = 4) -> Lot:
    return Lot(name, name, kg, first, last, Place(30.25, 75.84), "bank")


def test_room_grows_only_after_straw_has_left():
    assert room_by_block() == (12_000, 18_000, 24_000, 30_000)


def test_the_ledger_adds_in_and_takes_out():
    rows = ledger({1: 12_000, 3: 6000})
    assert [r["fullest_t"] for r in rows] == [60, 54, 54, 48]
    assert [r["stock_t"] for r in rows] == [54, 48, 48, 48]
    assert max(r["fullest_t"] for r in rows) <= CAPACITY_KG / 1000


def test_two_loads_cannot_both_arrive_early_but_can_be_spread_out():
    day = pickup_day(tuple(lot(n, 6000, 1, 1) for n in "ABC"))
    plan = schedule(day)
    assert len(plan.trips) == 2  # two trucks, 12 t of room
    [left] = [x for x in day.lots if x.id not in {t.lot_id for t in plan.trips}]
    assert why_left(day, plan, left) == "no truck big enough is free in its pickup window"


def test_the_checker_catches_a_store_that_is_over_full_for_a_while():
    day = pickup_day((lot("A", 6000), lot("B", 6000), lot("C", 6000)))
    plan = schedule(day)
    early = replace(plan, trips=tuple(replace(t, block=1) for t in plan.trips))
    assert any("over full in block 1" in p for p in find_problems(day, early))
    assert find_problems(day, plan) == []


def test_a_full_store_is_the_reason_given():
    day = pickup_day(tuple(lot(n, 5900, 1, 1) for n in "AB") + (lot("C", 5900, 1, 1),))
    day = replace(day, trucks=day.trucks + (replace(day.trucks[0], id="T9"),))
    plan = schedule(day)
    [left] = [x for x in day.lots if x.id not in {t.lot_id for t in plan.trips}]
    assert why_left(day, plan, left) == "no buyer has room left for it"

"""The worked example: a 10 t lot that must leave by day 3."""

from dataclasses import replace

import pytest

from app.checker import find_problems
from app.models import Buyer, Place
from app.offers import BANK, DIRECT, LOCAL, OFFERS, compare
from app.pickup_plan import pickup_day, schedule
from app.pickups import Refused, Request, make_lots
from app.stages import Field, Season

SQUARE = ((30.25, 75.84), (30.25, 75.842), (30.252, 75.842), (30.252, 75.84))
SEASON = Season(("d1",), (0.0,), (), "", (Field("A", 1.0, SQUARE, (), ()), Field("B", 1.0, SQUARE, (), ())))
STAGES = {"A": ["maturing"], "B": ["harvested"]}


def by_offer(rows):
    return {row["offer"]: row for row in rows}


def test_the_worked_example():
    rows = by_offer(compare(10, 3))
    assert [rows[k]["net_inr"] for k in (DIRECT, BANK, LOCAL)] == [11_000, 10_000, 11_500]
    assert "day 4" in rows[DIRECT]["problem"]
    assert rows[BANK]["problem"] is None and rows[LOCAL]["problem"] is None


def test_the_highest_price_is_not_the_most_money():
    assert max(OFFERS, key=lambda k: OFFERS[k].price) == BANK
    assert min(OFFERS, key=lambda k: OFFERS[k].net_per_t) == BANK


@pytest.mark.parametrize("weights, first", [
    ({"money": 1, "clear": 0, "paid": 0}, LOCAL),
    ({"money": 0, "clear": 1, "paid": 0}, BANK),
    ({"money": 0, "clear": 0, "paid": 1}, LOCAL),
])
def test_the_farmers_weights_decide_the_order(weights, first):
    assert compare(10, 14, weights)[0]["offer"] == first


def test_an_offer_past_the_deadline_is_listed_last_and_not_scored():
    rows = compare(10, 1)
    assert [r["offer"] for r in rows] == [BANK, LOCAL, DIRECT]
    assert rows[1]["score"] is None and rows[1]["problem"]


def ask(name, offer, clear_by=None) -> Request:
    return Request(name, True, 1, 4, offer=offer, clear_by=clear_by)


def test_a_choice_that_misses_the_deadline_is_refused():
    with pytest.raises(Refused, match="day 4"):
        make_lots([ask("A", DIRECT, clear_by=3)], SEASON, STAGES, "d1")


def test_each_load_goes_only_to_the_kind_of_buyer_the_farmer_chose():
    lots = make_lots([ask("A", DIRECT), ask("B", BANK)], SEASON, STAGES, "d1")[0]
    day = pickup_day(lots)
    plan = schedule(day)
    went_to = {trip.lot_id: trip.buyer_id for trip in plan.trips}
    assert went_to["B"] == "BANK" and went_to["A"] in ("BIO", "BOARD")
    swapped = replace(plan, trips=tuple(replace(t, buyer_id="BANK", distance_m=day.trip_m[(t.lot_id, "BANK")]) for t in plan.trips))
    assert any("chose" in problem for problem in find_problems(day, swapped))


def test_the_bank_is_only_in_the_day_when_somebody_chose_it():
    assert [b.id for b in pickup_day(()).buyers] == ["BIO", "BOARD"]


def test_local_pickup_uses_none_of_our_trucks():
    from app.main import PickupAsks, planned_pickups
    from app.stages import load_season, season_stages

    season, stages = load_season(), season_stages()
    date = season.dates[4]
    image = season.dates.index(date)
    field = next(f for f in season.fields if stages[f.id][image] == "maturing" and f.hectares < 1)
    ask = {"field": field.id, "confirmed": True, "first_block": 1, "last_block": 4, "offer": LOCAL}
    result = planned_pickups(PickupAsks(date=date, requests=[ask]))
    assert result["plan"]["trips"] == [] and result["left"] == []
    assert [load["lot"] for load in result["local"]] == [field.id]

from dataclasses import replace

import pytest

from app.baseline import nearest_first
from app.buyers import buyer_results
from app.models import Buyer, Lot, Scenario, Truck
from app.planner import optimise
from app.report import compare
from app.scenarios import sangrur_day


def small_day(far_minimum_kg):
    """Two 4 t lots, one truck, and a far buyer who may need straw."""
    return Scenario(
        name="Two buyers",
        blocks=(1, 2),
        lots=(Lot("A", "A", 4000, 1, 2), Lot("B", "B", 4000, 1, 2)),
        trucks=(Truck("T", 4000, frozenset({1, 2})),),
        buyers=(Buyer("NEAR", "Near", 8000), Buyer("FAR", "Far", 8000, minimum_kg=far_minimum_kg)),
        trip_m={("A", "NEAR"): 10_000, ("B", "NEAR"): 10_000, ("A", "FAR"): 30_000, ("B", "FAR"): 20_000},
    )


def delivered(day):
    return {b.id: b.delivered_kg for b in buyer_results(day, optimise(day))}


def test_without_a_minimum_the_nearest_buyer_gets_everything():
    assert delivered(small_day(0)) == {"NEAR": 8000, "FAR": 0}


def test_minimum_order_is_met_with_the_shorter_of_the_two_far_trips():
    day = small_day(3000)
    assert delivered(day) == {"NEAR": 4000, "FAR": 4000}
    assert optimise(day).distance_m == 30_000


def test_minimum_order_never_leaves_more_straw_behind():
    # One trip only. The 5 t lot fits NEAR alone, so serving FAR would waste a tonne.
    day = small_day(0)
    day = replace(
        day,
        blocks=(1,),
        lots=(Lot("A", "A", 5000, 1, 1), Lot("B", "B", 4000, 1, 1)),
        trucks=(Truck("T", 5000, frozenset({1})),),
        buyers=(Buyer("NEAR", "Near", 5000), Buyer("FAR", "Far", 4000, minimum_kg=4000)),
    )
    plan = optimise(day)
    assert plan.missed_kg == 4000
    assert [b.short_kg for b in buyer_results(day, plan)] == [0, 4000]
    assert "Warning: FAR will be 4.0 t below its minimum order" in compare(day, nearest_first(day), plan)


def test_sangrur_buyers_get_their_minimum_orders():
    day = sangrur_day()
    manual, planned = buyer_results(day, nearest_first(day)), buyer_results(day, optimise(day))
    assert [b.short_kg for b in manual] == [0, 3800]
    assert [b.short_kg for b in planned] == [0, 0]
    for buyer in planned:
        assert sum(buyer.arrivals_kg.values()) == buyer.delivered_kg


def test_minimum_above_capacity_is_rejected():
    with pytest.raises(ValueError, match="minimum order"):
        Buyer("X", "X", 1000, minimum_kg=2000)

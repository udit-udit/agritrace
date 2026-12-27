"""Village shares worked out by hand, and a fair plan that never trades straw for them."""

from fastapi.testclient import TestClient

from app.checker import find_problems
from app.fairness import fair_plan, village_service, worst_share_pct
from app.main import app
from app.models import Buyer, Lot, Plan, Scenario, Trip, Truck
from app.planner import optimise
from app.scenarios import five_farms, short_of_trucks

client = TestClient(app)


def day(*lots, blocks=(1, 2)) -> Scenario:
    return Scenario(
        "t", blocks, lots, (Truck("T", 6000, frozenset(blocks)),), (Buyer("D", "Depot", 100_000),),
        {(lot.id, "D"): 1000 if lot.village == "near" else 9000 for lot in lots},
    )


def test_shares_add_up_each_villages_loads():
    d = day(Lot("a", "near", 3000, 1, 2), Lot("b", "near", 1000, 1, 2), Lot("c", "far", 4000, 1, 2))
    plan = Plan("x", d.requested_kg, (Trip("T", "b", "D", 1, 1000, 1000),))
    assert [(r["village"], r["share_pct"]) for r in village_service(d, plan)] == [("near", 25), ("far", 0)]


def test_between_equal_tonnes_the_fair_plan_serves_both_villages():
    # Two trips, three equal loads: the short plan takes both near ones and skips the far village.
    d = day(Lot("n1", "near", 5000, 1, 2), Lot("n2", "near", 5000, 1, 2), Lot("f", "far", 5000, 1, 2))
    best = optimise(d)
    fair = fair_plan(d, best)
    assert worst_share_pct(d, best) == 0
    assert worst_share_pct(d, fair) == 50
    assert fair.missed_kg == best.missed_kg == 5000 and fair.distance_m > best.distance_m
    assert find_problems(d, fair) == []


def test_fairness_never_leaves_more_straw():
    d = day(Lot("n1", "near", 6000, 1, 2), Lot("n2", "near", 6000, 1, 2), Lot("f", "far", 1000, 1, 2))
    fair = fair_plan(d, optimise(d))
    assert fair.missed_kg == 1000  # collecting the far village would leave 6 t instead of 1 t


def test_with_nothing_left_out_the_optimised_plan_is_already_fair():
    d = five_farms()
    best = optimise(d)
    assert fair_plan(d, best) is best and worst_share_pct(d, best) == 100


def test_the_third_sample_day_shows_the_difference():
    d = short_of_trucks()
    best = optimise(d)
    fair = fair_plan(d, best)
    assert worst_share_pct(d, fair) > worst_share_pct(d, best)
    assert fair.missed_kg == best.missed_kg


def test_the_api_gives_shares_and_a_fair_plan():
    body = client.get("/api/days/two-trucks/comparison").json()
    assert min(r["share_pct"] for r in body["fair"]["villages"]) > min(r["share_pct"] for r in body["optimised"]["villages"])

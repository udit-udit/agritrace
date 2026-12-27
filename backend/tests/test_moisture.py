"""Straw goes only to plants that accept its moisture, whichever way the day is planned."""

from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app.baseline import deadline_first, nearest_first
from app.checker import find_problems
from app.main import app
from app.models import Buyer, Lot, Scenario, Trip, Truck
from app.own_day import OwnDay, build, read_farms
from app.planner import optimise
from app.repair import Breakdown, repair
from app.scenarios import moisture_day

client = TestClient(app)


@pytest.mark.parametrize("straw, limit, ok", [(12, 12, True), (12.1, 12, False), (40, None, True), (None, None, True), (None, 20, False)])
def test_a_plant_takes_straw_up_to_its_limit(straw, limit, ok):
    lot = Lot("a", "A", 1000, 1, 1, moisture_pct=straw)
    assert Buyer("B", "Plant", 1000, max_moisture_pct=limit).accepts(lot) is ok


@pytest.mark.parametrize("method", [nearest_first, deadline_first, optimise])
def test_every_method_respects_the_limits(method):
    day = moisture_day()
    plan = method(day)
    assert find_problems(day, plan) == []
    lots, plants = {l.id: l for l in day.lots}, {b.id: b for b in day.buyers}
    assert all(lots[t.lot_id].moisture_pct <= plants[t.buyer_id].max_moisture_pct for t in plan.trips)


def test_dry_straw_makes_way_for_wet_straw():
    """The near plant takes anything and has room for one load. Nearest first gives it the dry one."""
    lots = (Lot("dry", "Dry", 4000, 1, 2, moisture_pct=10), Lot("wet", "Wet", 4000, 1, 2, moisture_pct=30))
    plants = (Buyer("ANY", "Any", 4000, max_moisture_pct=40), Buyer("STRICT", "Strict", 4000, max_moisture_pct=12))
    km = {("dry", "ANY"): 1000, ("dry", "STRICT"): 9000, ("wet", "ANY"): 5000, ("wet", "STRICT"): 5000}
    day = Scenario("t", (1, 2), lots, (Truck("T", 6000, frozenset((1, 2))),), plants, km)
    assert nearest_first(day).missed_kg == 4000
    best = optimise(day)
    assert best.missed_kg == 0 and {t.lot_id: t.buyer_id for t in best.trips} == {"dry": "STRICT", "wet": "ANY"}


def test_the_checker_catches_straw_that_is_too_wet():
    day = moisture_day()
    plan = optimise(day)
    wet = replace(plan, trips=(Trip("T1", "S07", "PELLET", 1, 3800, day.trip_m[("S07", "PELLET")]),))
    assert any("28% moisture, but PELLET takes up to 12%" in p for p in find_problems(day, wet))


def test_a_repair_respects_the_limits_too():
    day = moisture_day()
    result = repair(day, optimise(day), Breakdown("T1", 2))
    assert find_problems(result.day, result.repaired) == []


def test_all_four_plants_are_served_on_the_sample_day():
    best = client.get("/api/days/moisture/comparison").json()["optimised"]
    assert best["uncollected_t"] == 0 and all(b["short_t"] == 0 for b in best["buyers"])


def test_moisture_can_be_typed_or_uploaded_and_defaults_to_the_usual():
    head = "name,tonnes,first_block,last_block,latitude,longitude"
    [given] = read_farms(f"{head},moisture_pct\nA,4,1,2,30.1,75.8,22\n")
    [left_out] = read_farms(f"{head}\nA,4,1,2,30.1,75.8\n")
    assert (given.moisture_pct, left_out.moisture_pct) == (22, 15)
    spot = {"lat": 30.25, "lon": 75.85}
    day = build(OwnDay.model_validate({
        "yard": spot, "farms": [given.model_dump()], "trucks": [{"capacity_t": 6}],
        "buyers": [{"name": "P", "capacity_t": 10, "max_moisture_pct": 20, "lat": 30.2, "lon": 75.8}],
    }))
    assert optimise(day).missed_kg == 4000  # 22% is too wet for a 20% limit

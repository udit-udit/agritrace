"""Web API. The browser asks for a day; the Python schedulers answer in JSON.

Run from the backend folder: uvicorn app.main:app --reload
Interactive documentation is then at http://127.0.0.1:8000/docs
"""

import json
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

from .baseline import deadline_first, nearest_first
from .benchmark import RESULTS
from .buyers import buyer_results
from .checker import find_problems, find_repair_problems
from .models import Place, Plan, Scenario, Trip, Truck
from .planner import optimise
from .repair import Breakdown, repair
from .report import km_per_tonne
from .scenarios import SCENARIOS

app = FastAPI(title="AgriTrace", description="Crop residue collection scheduling on simulated data")


def place_json(place: Place | None) -> dict | None:
    return {"lat": place.lat, "lon": place.lon} if place else None


def day_json(day: Scenario) -> dict:
    return {
        "name": day.name,
        "simulated": True,
        "blocks": day.blocks,
        "yard": place_json(day.yard),
        "lots": [
            {
                "id": lot.id,
                "village": lot.village,
                "tonnes": lot.mass_kg / 1000,
                "first_block": lot.first_block,
                "last_block": lot.last_block,
                "place": place_json(lot.place),
            }
            for lot in day.lots
        ],
        "trucks": [
            {"id": truck.id, "capacity_t": truck.capacity_kg / 1000, "blocks": sorted(truck.blocks)}
            for truck in day.trucks
        ],
        "buyers": [
            {
                "id": buyer.id,
                "name": buyer.name,
                "capacity_t": buyer.capacity_kg / 1000,
                "minimum_t": buyer.minimum_kg / 1000,
                "place": place_json(buyer.place),
            }
            for buyer in day.buyers
        ],
    }


def trip_json(trip: Trip) -> dict:
    return {
        "block": trip.block,
        "truck": trip.truck_id,
        "lot": trip.lot_id,
        "buyer": trip.buyer_id,
        "tonnes": trip.mass_kg / 1000,
        "km": round(trip.distance_m / 1000, 1),
    }


def plan_json(day: Scenario, plan: Plan) -> dict:
    problems = find_problems(day, plan)
    if problems:
        raise HTTPException(500, f"{plan.method} schedule failed the checker: {'; '.join(problems)}")
    taken = {trip.lot_id for trip in plan.trips}
    ratio = km_per_tonne(plan)
    return {
        "method": plan.method,
        "proven_best": plan.proven_best,
        "collected_t": plan.collected_kg / 1000,
        "uncollected_t": plan.missed_kg / 1000,
        "travel_km": round(plan.distance_m / 1000, 1),
        "km_per_tonne": round(ratio, 2) if ratio is not None else None,
        "buyers": [
            {
                "id": buyer.id,
                "delivered_t": buyer.delivered_kg / 1000,
                "capacity_used_pct": round(100 * buyer.capacity_used, 1),
                "short_t": buyer.short_kg / 1000,
                "km_per_tonne": round(buyer.km_per_tonne, 2) if buyer.km_per_tonne is not None else None,
                "arrivals_t": {block: kg / 1000 for block, kg in buyer.arrivals_kg.items()},
            }
            for buyer in buyer_results(day, plan)
        ],
        "uncollected_lots": [lot.id for lot in day.lots if lot.id not in taken],
        "trips": [trip_json(trip) for trip in sorted(plan.trips, key=lambda t: (t.block, t.truck_id))],
    }


@lru_cache  # the days never change, so each one is solved once
def comparison_json(day_id: str) -> dict:
    day = SCENARIOS[day_id]()
    return {
        "day": day_json(day),
        "manual": plan_json(day, nearest_first(day)),
        "deadline": plan_json(day, deadline_first(day)),
        "optimised": plan_json(day, optimise(day)),
    }


# A 6 t truck the dispatcher could hire when one breaks down.
SPARE_CAPACITY_KG = 6000


@lru_cache(maxsize=200)
def breakdown_json(day_id: str, truck: str, block: int, spare: bool, keep_farms: bool) -> dict:
    day = SCENARIOS[day_id]()
    extra = Truck("SPARE", SPARE_CAPACITY_KG, frozenset(day.blocks)) if spare else None
    morning = optimise(day)
    result = repair(day, morning, Breakdown(truck, block), extra, keep_farms=keep_farms)
    problems = find_repair_problems(day, morning, result.repaired, truck, block, extra, keep_farms)
    if problems:
        raise HTTPException(500, f"The repair failed the checker: {'; '.join(problems)}")

    before = {trip.lot_id: trip for trip in morning.trips}
    after = {trip.lot_id: trip for trip in result.repaired.trips}
    changed = [lot.id for lot in day.lots if before.get(lot.id) != after.get(lot.id)]
    return {
        "truck": truck,
        "block": block,
        "day": day_json(result.day),
        "morning": plan_json(day, morning),
        "do_nothing": plan_json(result.day, result.do_nothing),
        "repaired": plan_json(result.day, result.repaired),
        "trips_lost": len(result.lost),
        "promised": len(result.promised),
        "kept": len(result.kept),
        "changes": [
            {
                "lot": lot_id,
                "before": trip_json(before[lot_id]) if lot_id in before else None,
                "after": trip_json(after[lot_id]) if lot_id in after else None,
            }
            for lot_id in changed
        ],
    }


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/api/days")
def list_days() -> list[dict]:
    return [{"id": day_id, "name": build().name} for day_id, build in SCENARIOS.items()]


def check_day(day_id: str) -> None:
    if day_id not in SCENARIOS:
        raise HTTPException(404, f"No day called {day_id}. Try: {', '.join(SCENARIOS)}")


@app.get("/api/days/{day_id}/comparison")
def comparison(day_id: str) -> dict:
    """Manual, deadline-first and optimised schedules for one day, all passed by the checker."""
    check_day(day_id)
    return comparison_json(day_id)


@app.get("/api/days/{day_id}/breakdown")
def breakdown(
    day_id: str, truck: str, block: int, spare: bool = False, keep_farms: bool = False
) -> dict:
    """Repair the optimised plan after a truck is lost from the start of a block."""
    check_day(day_id)
    day = SCENARIOS[day_id]()
    if truck not in {t.id for t in day.trucks}:
        raise HTTPException(422, f"No truck called {truck}. Try: {', '.join(t.id for t in day.trucks)}")
    if block not in day.blocks:
        raise HTTPException(422, f"No block {block}. Try: {', '.join(map(str, day.blocks))}")
    return breakdown_json(day_id, truck, block, spare, keep_farms)


def saved_result(name: str) -> dict:
    file = RESULTS / f"{name}.json"
    if not file.exists():
        raise HTTPException(404, f"No saved {name} results. The README says how to create them")
    return json.loads(file.read_text())


@app.get("/api/benchmark")
def benchmark() -> dict:
    """Saved summary of every schedule on many random simulated days."""
    return saved_result("benchmark")


@app.get("/api/breakdowns")
def breakdowns() -> dict:
    """Saved summary of one random truck breakdown on each of the same days."""
    return saved_result("breakdowns")


# Serve the built web page too, so one server and one link are enough.
WEB_PAGE = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if WEB_PAGE.exists():
    app.mount("/", StaticFiles(directory=WEB_PAGE, html=True))

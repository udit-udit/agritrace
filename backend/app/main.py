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
from .checker import find_problems
from .models import Place, Plan, Scenario
from .planner import optimise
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
        "trips": [
            {
                "block": trip.block,
                "truck": trip.truck_id,
                "lot": trip.lot_id,
                "buyer": trip.buyer_id,
                "tonnes": trip.mass_kg / 1000,
                "km": round(trip.distance_m / 1000, 1),
            }
            for trip in sorted(plan.trips, key=lambda t: (t.block, t.truck_id))
        ],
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


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/api/days")
def list_days() -> list[dict]:
    return [{"id": day_id, "name": build().name} for day_id, build in SCENARIOS.items()]


@app.get("/api/days/{day_id}/comparison")
def comparison(day_id: str) -> dict:
    """Manual, deadline-first and optimised schedules for one day, all passed by the checker."""
    if day_id not in SCENARIOS:
        raise HTTPException(404, f"No day called {day_id}. Try: {', '.join(SCENARIOS)}")
    return comparison_json(day_id)


@app.get("/api/benchmark")
def benchmark() -> dict:
    """Saved summary of both schedules on many random simulated days."""
    file = RESULTS / "benchmark.json"
    if not file.exists():
        raise HTTPException(404, "No benchmark saved yet. Run: python -m app.benchmark")
    return json.loads(file.read_text())


# Serve the built web page too, so one server and one link are enough.
WEB_PAGE = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if WEB_PAGE.exists():
    app.mount("/", StaticFiles(directory=WEB_PAGE, html=True))

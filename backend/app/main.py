"""Web API. The browser asks for a day; the Python schedulers answer in JSON.

Run from the backend folder: uvicorn app.main:app --reload
Interactive documentation is then at http://127.0.0.1:8000/docs
"""

import csv
import io
import json
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field as Limit
from typing import Literal

from .bank import CAPACITY_KG as BANK_KG, ledger
from .alerts import maturing_kg, weekly_need_kg, weeks
from .baseline import deadline_first, nearest_first
from .benchmark import RESULTS
from .buyers import buyer_results
from .checker import find_lock_problems, find_problems, find_repair_problems
from .dispatch import Lock, Refused as LockRefused, plan_with
from .fairness import fair_plan, village_service
from .fleet import TOWNS, quotes
from .fragility import SCENARIOS as BAD_DAYS, risk
from .harvest_check import season_check
from .inspection import FAILED, WAITING, check
from .models import Place, Plan, Scenario, Trip, Truck
from .offers import BANK, DIRECT, LOCAL, OFFERS, compare
from .own_day import BadDay, OwnDay, build, plans, read_farms
from .pickup_plan import pickup_day, schedule, why_left
from .pickups import AREA_LIMITS, MAX_LOAD_KG, MAX_LOADS, Refused, Request, baler_calendar, busy_blocks, make_lots, order_kg
from .planner import optimise
from .rain import BALE_KG, STORE, hit_by_rain, outside, shelter_plans
from .repair import Breakdown, repair
from .report import km_per_tonne
from .scenarios import SCENARIOS
from .storage import COVER_INR_PER_T, KEEP_INR_PER_T_DAY, MOVE_INR_PER_T, Order, answer as storage_answer
from .straw import as_json as straw_json
from .supply import daily_capacity_kg, supply
from .support import TRUCK_INR, results as support_results
from .weather import EVENING, RAIN_CHANCE, RAIN_MM, URL, forecast, read
from .visits import COLUMNS as VISIT_COLUMNS
from .visits import visit_rows
from .stages import FOLDER as PHOTOS
from .stages import MAX_HAZE, STAGES, load_season, season_stages

app = FastAPI(title="AgriTrace", description="Crop residue collection scheduling on simulated data")
app.add_middleware(GZipMiddleware)  # the crop map is about 800 KB, or 120 KB zipped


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
                "moisture_pct": lot.moisture_pct,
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
                "max_moisture_pct": buyer.max_moisture_pct,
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
        "villages": village_service(day, plan),
        "risk": {"days": BAD_DAYS, **risk(day, plan)},
        "trips": [trip_json(trip) for trip in sorted(plan.trips, key=lambda t: (t.block, t.truck_id))],
    }


@lru_cache  # the days never change, so each one is solved once
def best_plan(day_id: str) -> Plan:
    return optimise(SCENARIOS[day_id]())


@lru_cache
def comparison_json(day_id: str) -> dict:
    day = SCENARIOS[day_id]()
    best = best_plan(day_id)
    return {
        "day": day_json(day),
        "manual": plan_json(day, nearest_first(day)),
        "deadline": plan_json(day, deadline_first(day)),
        "optimised": plan_json(day, best),
        "fair": plan_json(day, fair_plan(day, best)),
    }


class LockAsk(BaseModel):
    lot: str = Limit(max_length=10)
    truck: str = Limit(max_length=10)
    block: int
    reason: str = Limit(max_length=80)


class DispatchAsk(BaseModel):
    priority: list[str] = Limit(default=[], max_length=MAX_LOADS)
    locks: list[LockAsk] = Limit(default=[], max_length=MAX_LOADS)


@app.post("/api/days/{day_id}/dispatch")
def dispatch(day_id: str, body: DispatchAsk) -> dict:
    """Replan a day with the dispatcher's priorities and locks, next to the plan without them."""
    check_day(day_id)
    day = SCENARIOS[day_id]()
    locks = tuple(Lock(a.lot, a.truck, a.block, a.reason) for a in body.locks)
    try:
        plan = plan_with(day, frozenset(body.priority), locks)
    except LockRefused as reason:
        raise HTTPException(422, str(reason))
    broken = find_lock_problems(plan, tuple((l.lot_id, l.truck_id, l.block) for l in locks))
    if broken:
        raise HTTPException(500, f"The plan failed the checker: {'; '.join(broken)}")
    return {"free": comparison_json(day_id)["optimised"], "controlled": plan_json(day, plan)}


@lru_cache
def support_json(day_id: str) -> list[dict]:
    def solve(changed: Scenario) -> Plan:
        plan = optimise(changed, seconds_per_goal=3)
        problems = find_problems(changed, plan)
        if problems:
            raise HTTPException(500, f"The schedule failed the checker: {'; '.join(problems)}")
        return plan

    return support_results(SCENARIOS[day_id](), solve)


@app.get("/api/days/{day_id}/support")
def support(day_id: str) -> list[dict]:
    """Straw cleared with one more truck, one more baler, or both."""
    check_day(day_id)
    return support_json(day_id)


@lru_cache
def shelter_json(day_id: str) -> list[dict]:
    day = SCENARIOS[day_id]()
    rows = []
    for name, changed, plan in shelter_plans(day, best_plan(day_id)):
        answer = plan_json(changed, plan)
        left = outside(changed, plan)
        rows.append({
            "name": name,
            # What the straw still in the field would sell for: the money the rain puts at risk.
            "at_risk_inr": round(sum(lot.mass_kg for lot in left) * OFFERS[DIRECT].price / 1000),
            "hire_inr": TRUCK_INR * (len(changed.trucks) - len(day.trucks)),
            "under_cover_t": answer["collected_t"],
            "stored_t": sum(t["tonnes"] for t in answer["trips"] if t["buyer"] == STORE.id),
            "travel_km": answer["travel_km"],
            "trips": answer["trips"],
            "outside": [{"lot": lot.id, "village": lot.village, "tonnes": lot.mass_kg / 1000} for lot in left],
        })
    return rows


@app.get("/api/forecast")
def rain_forecast() -> dict:
    """Real forecast for the next seven days. days is null when the service refuses our server;
    the page then asks the service itself, at source."""
    return {
        "days": forecast(),
        "limits": {"chance_pct": RAIN_CHANCE, "mm": RAIN_MM},
        "source": URL,
    }


class Hourly(BaseModel):
    time: list[str] = Limit(max_length=400)
    precipitation_probability: list[int | None] = Limit(max_length=400)
    precipitation: list[float | None] = Limit(max_length=400)


class ForecastReply(BaseModel):
    hourly: Hourly


@app.post("/api/forecast/read")
def read_forecast(body: ForecastReply) -> list[dict]:
    """The same days from the service's own answer, when a browser had to fetch it for us."""
    try:
        return read(body.model_dump())
    except ValueError:
        raise HTTPException(422, "These are not hourly times")


class WetDays(BaseModel):
    # For each day, the parts of it with rain: 0 before work, 1 to 4 the blocks, 5 the evening
    days: list[list[int]] = Limit(max_length=16)


@app.post("/api/days/{day_id}/rain")
def rain_effect(day_id: str, body: WetDays) -> dict:
    """What rain on each day could spoil if that day's work is this day's plan."""
    check_day(day_id)
    if any(part not in range(EVENING + 1) for parts in body.days for part in parts):
        raise HTTPException(422, f"The parts of a day are 0 to {EVENING}")
    day, plan = SCENARIOS[day_id](), best_plan(day_id)
    price = OFFERS[DIRECT].price
    hits = [hit_by_rain(day, plan, parts) for parts in body.days]
    return {
        "bale_kg": BALE_KG,
        "loads": len(day.lots),
        "trips": len(plan.trips),
        "days": [{**hit, "at_risk_inr": round(hit["outside_t"] * price)} for hit in hits],
    }


class StorageAsk(BaseModel):
    kind: Literal["store", "cover"]
    tonnes: float = Limit(gt=0, le=30)
    start: date
    days: int = Limit(ge=1, le=14)


class StorageAsks(BaseModel):
    orders: list[StorageAsk] = Limit(max_length=30)


@app.post("/api/storage")
def storage(body: StorageAsks) -> dict:
    """Prices for orders of covered storage, and whether each fits. Nothing is stored or booked."""
    orders = [Order(ask.kind, round(ask.tonnes * 1000), ask.start, ask.days) for ask in body.orders]
    return {
        **storage_answer(orders),
        "prices": {"move_per_t": MOVE_INR_PER_T, "keep_per_t_day": KEEP_INR_PER_T_DAY, "cover_per_t": COVER_INR_PER_T},
        "sale_per_t": OFFERS[DIRECT].price,
    }


INDIA = timezone(timedelta(hours=5, minutes=30))


@app.get("/api/balers")
def balers(
    lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180), hectares: float = Query(gt=0, le=200)
) -> dict:
    """Balers near a field, each with its price for the job and a week of invented bookings from tomorrow."""
    return {
        "towns": [{"name": name, **place_json(place)} for name, place in TOWNS.items()],
        "tonnes": order_kg(hectares) / 1000,
        "machines": quotes(Place(lat, lon), hectares, datetime.now(INDIA).date() + timedelta(days=1)),
    }


@app.get("/api/days/{day_id}/shelter")
def shelter(day_id: str) -> list[dict]:
    """What to move under cover on this day if rain is coming."""
    check_day(day_id)
    if SCENARIOS[day_id]().yard is None:
        raise HTTPException(422, "This day has no map locations, so trips to the store cannot be planned")
    return shelter_json(day_id)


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


@app.post("/api/own-day/plan")
def own_day(body: OwnDay) -> dict:
    """The same three checked schedules for a day the user entered. Nothing is stored."""
    try:
        day = build(body)
    except BadDay as reason:
        raise HTTPException(422, str(reason))
    return {
        "day": {**day_json(day), "simulated": False},
        **{method: plan_json(day, plan) for method, plan in plans(day).items()},
    }


class FarmFile(BaseModel):
    text: str = Limit(max_length=20_000)


@app.post("/api/own-day/farms")
def own_farms(body: FarmFile) -> list[dict]:
    """Read farms from the text of a CSV file and return them for the form."""
    try:
        return [farm.model_dump() for farm in read_farms(body.text)]
    except BadDay as reason:
        raise HTTPException(422, str(reason))


def saved_result(name: str) -> dict:
    file = RESULTS / f"{name}.json"
    if not file.exists():
        raise HTTPException(404, f"No saved {name} results. The README says how to create them")
    return json.loads(file.read_text())


@lru_cache
def tested_days() -> list[dict]:
    """The straw left on each tested day, from the saved rows."""
    file = RESULTS / "benchmark.csv"
    if not file.exists():
        return []
    with file.open() as rows:
        return [
            {"seed": int(row["seed"]), "manual_t": int(row["manual_missed_kg"]) / 1000, "optimised_t": int(row["optimised_missed_kg"]) / 1000}
            for row in csv.DictReader(rows)
        ]


@app.get("/api/benchmark")
def benchmark() -> dict:
    """Saved summary of every schedule on many random simulated days."""
    return {**saved_result("benchmark"), "per_day": tested_days()}


@app.get("/api/large-day")
def large_days() -> dict:
    """Saved results on five invented days with 100 farms and 20 trucks."""
    return saved_result("large_day")


@app.get("/api/breakdowns")
def breakdowns() -> dict:
    """Saved summary of one random truck breakdown on each of the same days."""
    return saved_result("breakdowns")


@lru_cache
def crops_json() -> dict:
    season = load_season()
    labels = season_stages()
    images = []
    for i, day in enumerate(season.dates):
        area = Counter()
        for field in season.fields:
            area[labels[field.id][i]] += field.hectares
        images.append({
            "date": day,
            "photo": f"/api/crops/photos/{day}.jpg",
            "hazy": season.haze[i] > MAX_HAZE,
            "hectares": {stage: round(area[stage], 1) for stage in STAGES},
        })
    return {
        "source": season.source,
        "corners": season.corners,
        "images": images,
        "pickup_limits": {
            "max_loads": MAX_LOADS,
            "max_load_kg": MAX_LOAD_KG,
            "loaded_kg_per_ha": order_kg(1),
            "area_share": AREA_LIMITS,
        },
        "harvest_check": season_check(),
        "supply": supply(season.dates, season.haze, season.fields, labels, daily_capacity_kg()),
        "buyer_t_per_day": daily_capacity_kg() / 1000,
        "fields": [
            {"id": f.id, "hectares": f.hectares, "outline": f.outline, "stages": labels[f.id]}
            for f in season.fields
        ],
    }


@app.get("/api/crops")
def crops() -> dict:
    """Real satellite fields near Sangrur, with the crop stage of each on every image date."""
    return crops_json()


@app.get("/api/crops/fields/{field_id}")
def crop_field(field_id: str) -> dict:
    """One field's greenness (NDVI) and moisture (NDMI) over the season, and its stages."""
    season = load_season()
    field = next((f for f in season.fields if f.id == field_id), None)
    if field is None:
        raise HTTPException(404, f"No field called {field_id}")
    return {
        "id": field.id,
        "hectares": field.hectares,
        "straw": straw_json(field.hectares),
        "history": [
            {
                "date": day,
                "hazy": haze > MAX_HAZE,
                "ndvi": None if green is None else green / 100,
                "ndmi": None if moist is None else moist / 100,
                "stage": stage,
            }
            for day, haze, green, moist, stage in zip(
                season.dates, season.haze, field.ndvi, field.ndmi, season_stages()[field.id]
            )
        ],
    }


@app.get("/api/crops/photos/{day}.jpg")
def crop_photo(day: str) -> FileResponse:
    """The satellite photo of one date, already drawn on the web map's grid."""
    if day not in load_season().dates:
        raise HTTPException(404, f"No satellite photo for {day}")
    return FileResponse(PHOTOS / f"{day}.jpg", headers={"Cache-Control": "public, max-age=86400"})


def csv_file(name: str, columns, rows) -> Response:
    sheet = io.StringIO()
    writer = csv.writer(sheet)
    writer.writerow(columns)
    writer.writerows(rows)
    return Response(
        sheet.getvalue(), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}"'}
    )


@app.get("/api/crops/visits/{day}.csv")
def visit_list(day: str) -> Response:
    """Fields marked maturing on an image date, largest first: farmers to ask."""
    season = load_season()
    if day not in season.dates:
        raise HTTPException(404, f"No satellite image for {day}")
    return csv_file(f"farmer-visits-{day}.csv", VISIT_COLUMNS, visit_rows(season, season_stages(), day))


@app.get("/api/crops/alerts/{day}")
def alerts(day: str, share: int = Query(10, ge=1, le=100)) -> dict:
    """Expected straw against buyer orders for three weeks, with chances we assumed."""
    season = load_season()
    if day not in season.dates:
        raise HTTPException(404, f"No satellite image for {day}")
    standing = maturing_kg(season.fields, season_stages(), season.dates.index(day))
    return {"standing_t": round(standing / 1000), "share_pct": share, "weeks": weeks(day, standing, share / 100, weekly_need_kg())}


class PickupAsk(BaseModel):
    field: str = Limit(max_length=10)
    confirmed: bool = False
    first_block: int
    last_block: int
    hectares: float | None = Limit(default=None, gt=0, le=1000)
    inspection: str | None = Limit(default=None, max_length=6)
    release_until: int | None = None
    offer: str = Limit(default=DIRECT, max_length=6)
    clear_by: int | None = Limit(default=None, ge=1, le=60)
    baled: bool = True


class PickupAsks(BaseModel):
    date: str = Limit(max_length=10)
    requests: list[PickupAsk] = Limit(max_length=MAX_LOADS)
    # (baler, block) pairs the machine owner keeps for their own work
    baler_busy: list[tuple[int, int]] = Limit(default=[], max_length=20)


def inspections(requests: tuple[Request, ...]) -> dict[str, dict]:
    """The inspection position of every order, judged on the whole field, not on one load."""
    outlines = {field.id: field.hectares for field in load_season().fields}
    result = {}
    for request in requests:
        outline = outlines[request.field_id]
        farmer = request.hectares or outline
        found = check(order_kg(farmer), outline, farmer, request.inspection)
        result[request.field_id] = {
            "field": request.field_id,
            "status": found.status,
            "reasons": found.reasons,
            "tonnes": order_kg(farmer) / 1000,
            "value_inr": found.value_inr,
        }
    return result


def field_of(lot_id: str) -> str:
    return lot_id.split("-")[0]  # load "F0012-2" belongs to field F0012


def bank_arrivals(plan: Plan) -> Counter:
    arrivals = Counter()
    for trip in plan.trips:
        if trip.buyer_id == "BANK":
            arrivals[trip.block] += trip.mass_kg
    return arrivals


@lru_cache(maxsize=100)
def pickups_json(date: str, requests: tuple[Request, ...], busy: tuple[frozenset[int], ...] = ()) -> dict:
    season = load_season()
    lots, late = make_lots(list(requests), season, season_stages(), date, busy)
    checks = inspections(requests)
    allowed = tuple(lot for lot in lots if checks[field_of(lot.id)]["status"] != FAILED)
    ours = tuple(lot for lot in allowed if lot.channel != LOCAL)  # a local buyer brings their own transport
    day = pickup_day(ours)
    plan = schedule(day)
    taken = {trip.lot_id for trip in plan.trips}
    answer = plan_json(day, plan)  # plan_json runs the independent checker
    for trip in answer["trips"]:
        trip["held"] = checks[field_of(trip["lot"])]["status"] == WAITING
    answer["held_t"] = round(sum(trip["tonnes"] for trip in answer["trips"] if trip["held"]), 3)
    return {
        "date": date,
        "day": day_json(day),
        "plan": answer,
        "inspections": list(checks.values()),
        "bookings": baler_calendar(list(requests), {field.id: field for field in season.fields}, busy),
        "bank": {"capacity_t": BANK_KG / 1000, "blocks": ledger(bank_arrivals(plan))}
        if any(lot.channel == BANK for lot in ours)
        else None,
        "local": [
            {"lot": lot.id, "tonnes": lot.mass_kg / 1000, "held": checks[field_of(lot.id)]["status"] == WAITING}
            for lot in allowed
            if lot.channel == LOCAL
        ],
        "left": [
            {"lot": lot.id, "tonnes": lot.mass_kg / 1000, "reason": why_left(day, plan, lot)}
            for lot in ours
            if lot.id not in taken
        ]
        + [
            {"lot": lot.id, "tonnes": lot.mass_kg / 1000, "reason": "it failed inspection"}
            for lot in lots
            if lot not in allowed
        ]
        + [
            {"lot": lot.id, "tonnes": lot.mass_kg / 1000, "reason": "the baler cannot finish it inside its pickup window"}
            for lot in late
        ],
    }


def planned_pickups(body: PickupAsks) -> dict:
    requests = tuple(Request(a.field, a.confirmed, a.first_block, a.last_block, a.hectares, a.inspection, a.release_until, a.offer, a.clear_by, a.baled) for a in body.requests)
    try:
        return pickups_json(body.date, requests, busy_blocks(body.baler_busy))
    except Refused as reason:
        raise HTTPException(422, str(reason))


@app.get("/api/pickups/offers")
def offers(
    hectares: float = Query(gt=0, le=1000),
    clear_by: int = Query(ge=1, le=60),
    money: int = Query(1, ge=0, le=5),
    clear: int = Query(1, ge=0, le=5),
    paid: int = Query(1, ge=0, le=5),
) -> list[dict]:
    """Every way to sell one field's straw, sorted by what the farmer says matters. Mock prices."""
    return compare(order_kg(hectares) / 1000, clear_by, {"money": money, "clear": clear, "paid": paid})


@app.post("/api/pickups/plan")
def pickups(body: PickupAsks) -> dict:
    """Give trucks, times and buyers to farmers' confirmed fields. Nothing is stored or booked."""
    return planned_pickups(body)


TRIP_SHEET_COLUMNS = ("block", "truck", "load", "tonnes_estimated", "latitude", "longitude", "buyer", "trip_km")


@app.post("/api/pickups/tripsheet")
def trip_sheet(body: PickupAsks) -> Response:
    """The same pickup plan as a CSV file for drivers. Loads held for inspection are left off."""
    result = planned_pickups(body)
    places = {lot["id"]: lot["place"] for lot in result["day"]["lots"]}
    buyers = {buyer["id"]: buyer["name"] for buyer in result["day"]["buyers"]}
    rows = []
    for trip in result["plan"]["trips"]:  # already in block and truck order
        if trip["held"]:
            continue
        place = places[trip["lot"]]
        rows.append([
            trip["block"], trip["truck"], trip["lot"], trip["tonnes"],
            round(place["lat"], 5), round(place["lon"], 5), buyers[trip["buyer"]], trip["km"],
        ])
    return csv_file(f"trip-sheet-{body.date}.csv", TRIP_SHEET_COLUMNS, rows)


# Serve the built web page too, so one server and one link are enough.
WEB_PAGE = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if WEB_PAGE.exists():
    app.mount("/", StaticFiles(directory=WEB_PAGE, html=True))

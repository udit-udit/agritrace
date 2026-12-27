"""A planning day typed in or uploaded by the user. It is planned and returned, never stored.

A farm with more straw than the largest truck carries is split into equal truck loads.
Distances use the same straight line x 1.3 estimate as the sample days.
"""

import csv
import io
from math import ceil

from pydantic import BaseModel, Field, ValidationError

from .baseline import deadline_first, nearest_first
from .fairness import fair_plan
from .geo import straight_line_m, trip_table
from .models import Buyer, Lot, Place, Plan, Scenario, Truck
from .planner import optimise

BLOCKS = (1, 2, 3, 4)
# Small limits keep one planning run short on a free server.
MAX_LOADS, MAX_TRUCKS, MAX_BUYERS = 20, 5, 5
MAX_KM = 200  # further than this from the yard is almost surely a typing mistake
SECONDS_PER_GOAL = 3
FAIR_SECONDS_PER_GOAL = 1  # it starts from the optimised plan, so it needs less
COLUMNS = ("name", "tonnes", "first_block", "last_block", "latitude", "longitude")
MOISTURE = "moisture_pct"  # an extra column that may be left out
USUAL_MOISTURE = 15  # used when nothing is given, as in straw.py


class BadDay(ValueError):
    """A day that cannot be planned, with the reason in plain words."""


class Spot(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)

    def place(self) -> Place:
        return Place(self.lat, self.lon)


class Farm(Spot):
    name: str = Field(min_length=1, max_length=40)
    tonnes: float = Field(ge=0.1, le=200)
    first_block: int = Field(ge=1, le=BLOCKS[-1])
    last_block: int = Field(ge=1, le=BLOCKS[-1])
    moisture_pct: float = Field(default=USUAL_MOISTURE, ge=0, le=80)


class OwnTruck(BaseModel):
    capacity_t: float = Field(ge=0.5, le=40)


class OwnBuyer(Spot):
    name: str = Field(min_length=1, max_length=40)
    capacity_t: float = Field(ge=0.1, le=1000)
    minimum_t: float = Field(default=0, ge=0, le=1000)
    max_moisture_pct: float = Field(default=100, ge=0, le=100)


class OwnDay(BaseModel):
    yard: Spot
    farms: list[Farm] = Field(min_length=1, max_length=MAX_LOADS)
    trucks: list[OwnTruck] = Field(min_length=1, max_length=MAX_TRUCKS)
    buyers: list[OwnBuyer] = Field(min_length=1, max_length=MAX_BUYERS)


def kg(tonnes: float) -> int:
    return round(tonnes * 100) * 10  # to the nearest 10 kg


def build(day: OwnDay) -> Scenario:
    """Turn the form into the same kind of day the schedulers already understand."""
    for stop in (*day.farms, *day.buyers):
        if straight_line_m(day.yard.place(), stop.place()) > MAX_KM * 1000:
            raise BadDay(f"{stop.name} is over {MAX_KM} km from the yard. Check that latitude and longitude are not swapped")
    trucks = tuple(Truck(f"T{n}", kg(t.capacity_t), frozenset(BLOCKS)) for n, t in enumerate(day.trucks, 1))
    largest = max(truck.capacity_kg for truck in trucks)
    lots = []
    for n, farm in enumerate(day.farms, 1):
        if farm.first_block > farm.last_block:
            raise BadDay(f"{farm.name}: the pickup window ends before it starts")
        total = kg(farm.tonnes)
        count = ceil(total / largest)
        share, extra = divmod(total, count)
        for part in range(count):
            name = f"F{n:02}" if count == 1 else f"F{n:02}-{part + 1}"
            lots.append(Lot(name, farm.name, share + (part < extra), farm.first_block, farm.last_block, farm.place(), moisture_pct=farm.moisture_pct))
    if len(lots) > MAX_LOADS:
        raise BadDay(f"That is {len(lots)} truck loads. One day takes at most {MAX_LOADS}")
    for buyer in day.buyers:
        if buyer.minimum_t > buyer.capacity_t:
            raise BadDay(f"{buyer.name}: the minimum order is larger than what they can take")
    buyers = tuple(
        Buyer(f"B{n}", b.name, kg(b.capacity_t), b.place(), kg(b.minimum_t), max_moisture_pct=b.max_moisture_pct)
        for n, b in enumerate(day.buyers, 1)
    )
    yard = day.yard.place()
    trips = trip_table(yard, tuple(lots), buyers)
    if min(trips.values()) <= 0:
        raise BadDay("The yard, a farm and a buyer are all at the same spot. Move one of them")
    return Scenario("Your own day", BLOCKS, tuple(lots), trucks, buyers, trips, yard)


def plans(day: Scenario) -> dict[str, Plan]:
    """The three schedules and the fair one. The optimiser starts from the better simple one, so it never does worse."""
    manual, deadline = nearest_first(day), deadline_first(day)
    start = min(manual, deadline, key=lambda plan: plan.missed_kg)
    best = optimise(day, seconds_per_goal=SECONDS_PER_GOAL, start=start.trips)
    return {
        "manual": manual,
        "deadline": deadline,
        "optimised": best,
        "fair": fair_plan(day, best, FAIR_SECONDS_PER_GOAL),
    }


def read_farms(text: str) -> list[Farm]:
    """Farms from a CSV file with the columns above, in any order. Names the row at fault."""
    text = text.removeprefix("\ufeff")  # Excel puts this invisible mark first
    head = text.split("\n", 1)[0]
    rows = csv.DictReader(io.StringIO(text), delimiter=";" if head.count(";") > head.count(",") else ",")
    rows.fieldnames = [(name or "").strip().lower() for name in rows.fieldnames or []]
    missing = [name for name in COLUMNS if name not in rows.fieldnames]
    if missing:
        raise BadDay(f"The file has no column called {', '.join(missing)}. It needs: {', '.join(COLUMNS)}")
    farms = []
    for row in rows:
        values = {name: (row[name] or "").strip() for name in COLUMNS}
        if not any(values.values()):
            continue
        if len(farms) == MAX_LOADS:
            raise BadDay(f"The file has more than {MAX_LOADS} farms")
        if (row.get(MOISTURE) or "").strip():
            values[MOISTURE] = row[MOISTURE].strip()
        values["lat"], values["lon"] = values.pop("latitude"), values.pop("longitude")
        try:
            farms.append(Farm.model_validate(values))
        except ValidationError as problem:
            first = problem.errors()[0]
            column = {"lat": "latitude", "lon": "longitude"}.get(first["loc"][0], first["loc"][0])
            raise BadDay(f"Line {rows.line_num}, {column}: {first['msg'].lower()}") from None
    if not farms:
        raise BadDay("The file has no farms in it")
    return farms

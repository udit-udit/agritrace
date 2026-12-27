"""Balers a farmer could hire: where each one stands, its price, and who has it when.

Every machine, price and booking is invented. The towns are real, so distances make sense.

    hours on the job = driving there at 20 km/h + tonnes / the baler's speed
    cost             = baling hours x price an hour + kilometres there and back x price a km

Other farmers' bookings are drawn at random from the machine and the date, so the same date
always shows the same bookings, and the calendar moves on as the days pass.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from math import ceil
from random import Random

from .geo import road_m
from .models import Place
from .pickups import BLOCKS, order_kg

TOWNS = {
    "Sangrur": Place(30.2458, 75.8421),
    "Sunam": Place(30.1280, 75.7990),
    "Longowal": Place(30.2140, 75.6850),
    "Dhuri": Place(30.3690, 75.8680),
    "Bhawanigarh": Place(30.2670, 76.0370),
    "Dirba": Place(30.0700, 75.9900),
}
DAYS = 7
BLOCK_H = 3
ROAD_KM_PER_H = 20  # a tractor pulling a baler
ACRES_PER_HA = 2.471


@dataclass(frozen=True)
class Machine:
    id: str
    owner: str
    town: str
    kind: str
    t_per_h: float
    inr_per_h: int
    inr_per_km: int
    includes: str
    wettest_pct: int  # straw wetter than this blocks it


MACHINES = (
    Machine("B1", "Sangrur Machinery Pool", "Sangrur", "Round baler", 4.0, 1500, 20, "tractor, driver and twine", 20),
    Machine("B2", "Sunam Farm Services", "Sunam", "Round baler", 4.0, 1400, 25, "tractor, driver and twine", 20),
    Machine("B3", "Dhuri Growers' Group", "Dhuri", "Small square baler", 2.5, 850, 15, "driver and twine, bring your own tractor", 18),
    Machine("B4", "Bhawanigarh Hiring Centre", "Bhawanigarh", "Large square baler", 8.0, 3400, 35, "tractor, driver, twine and a loader", 22),
    Machine("B5", "Longowal Village Society", "Longowal", "Small square baler", 2.5, 800, 15, "tractor and driver, twine is extra", 18),
    Machine("B6", "Dirba Straw Works", "Dirba", "Round baler with raker", 5.0, 2100, 25, "tractor, driver, twine and raking", 20),
)


def bookings(machine: Machine, day: date) -> list[dict]:
    """Other farmers who have this baler on a date. Invented, and always the same for the same date."""
    draw = Random(f"{machine.id} {day.isoformat()}")
    rows, block = [], 1
    while block <= BLOCKS[-1]:
        length = draw.choice((0, 0, 1, 1, 2)) if draw.random() < 0.85 else 0
        length = min(length, BLOCKS[-1] - block + 1)
        if length:
            rows.append({
                "blocks": list(range(block, block + length)),
                "village": draw.choice(sorted(TOWNS)),
                "acres": draw.randint(2 * length, 5 * length),
            })
        block += length or 1
    return rows


def first_free(week: list[dict], blocks: int) -> dict | None:
    """The first run of free blocks long enough for the job, inside one day."""
    for day in week:
        taken = {block for booking in day["bookings"] for block in booking["blocks"]}
        for start in BLOCKS[: len(BLOCKS) - blocks + 1]:
            if taken.isdisjoint(range(start, start + blocks)):
                return {"date": day["date"], "block": start}
    return None


def quotes(place: Place, hectares: float, today: date) -> list[dict]:
    """Every baler with its price for this field, cheapest first."""
    kg = order_kg(hectares)
    rows = []
    for machine in MACHINES:
        home = TOWNS[machine.town]
        km = road_m(home, place) / 1000
        travel_h, bale_h = km / ROAD_KM_PER_H, kg / 1000 / machine.t_per_h
        blocks = ceil((travel_h + bale_h) / BLOCK_H - 1e-9)
        week = [
            {"date": day.isoformat(), "bookings": bookings(machine, day)}
            for day in (today + timedelta(days=n) for n in range(DAYS))
        ]
        work, drive = round(bale_h * machine.inr_per_h), round(2 * km * machine.inr_per_km)
        rows.append({
            "id": machine.id,
            "owner": machine.owner,
            "town": machine.town,
            "place": {"lat": home.lat, "lon": home.lon},
            "kind": machine.kind,
            "t_per_h": machine.t_per_h,
            "inr_per_h": machine.inr_per_h,
            "inr_per_km": machine.inr_per_km,
            "includes": machine.includes,
            "wettest_pct": machine.wettest_pct,
            "km": round(km, 1),
            "travel_h": round(travel_h, 1),
            "bale_h": round(bale_h, 1),
            "blocks": blocks,  # more than 4 cannot be done in one day
            "work_inr": work,
            "drive_inr": drive,
            "total_inr": work + drive,
            "inr_per_t": round((work + drive) / (kg / 1000)),
            "first_free": first_free(week, blocks) if blocks <= len(BLOCKS) else None,
            "week": week,
        })
    return sorted(rows, key=lambda row: (row["total_inr"], row["id"]))

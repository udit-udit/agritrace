"""Which extra help clears the most straw: a truck, a baler, or both?

Straw has to be baled and then carried, so the slower of the two decides. Adding one
alone can do little while the pair does a lot, which is why both are tried together.
Each option is scheduled in full by the same optimiser and passes the same checker.

    extra made = extra tonnes x what a tonne leaves the farmer - hire

What a tonne leaves is the direct offer of offers.py after its costs. That already pays for
transport, so with a hired truck the true gain is a little higher than shown.

Unlike the other pages, none of the straw is assumed to be baled yet. Balers start 3 hours
before the first truck block and take farms in order of deadline. Hire prices are invented.
"""

from dataclasses import replace

from .baling import BALERS, Job, first_block_after, ready_hours
from .models import Plan, Scenario, Truck
from .offers import DIRECT, OFFERS

HEAD_START_H = 3
TRUCK_KG = 6000
TRUCK_INR, BALER_INR = 4000, 6000  # to hire for the day
OPTIONS = (
    ("today", "As today", 0, 0),
    ("truck", "One more truck", 1, 0),
    ("baler", "One more baler", 0, 1),
    ("both", "Both", 1, 1),
)


def option_day(day: Scenario, extra_trucks: int, balers: int) -> Scenario:
    """The day with each lot's window opening only once it is baled; hopeless lots are left out."""
    order = sorted(day.lots, key=lambda lot: (lot.last_block, lot.first_block, lot.id))
    hours = ready_hours([Job(0, (lot.mass_kg,)) for lot in order], balers)  # already raked
    ready = {lot.id: first_block_after(max(0, hour - HEAD_START_H)) for lot, (hour,) in zip(order, hours)}
    lots = tuple(
        replace(lot, first_block=max(lot.first_block, ready[lot.id]))
        for lot in day.lots
        if max(lot.first_block, ready[lot.id]) <= lot.last_block
    )
    spare = (Truck("EXTRA", TRUCK_KG, frozenset(day.blocks)),) * extra_trucks
    return replace(day, lots=lots, trucks=day.trucks + spare)


def results(day: Scenario, solve) -> list[dict]:
    """One row for each option. solve turns a day into a checked plan."""
    rows = []
    for key, name, trucks, balers in OPTIONS:
        changed = option_day(day, trucks, BALERS + balers)
        plan: Plan = solve(changed)
        cleared = plan.collected_kg
        rows.append({
            "option": key,
            "name": name,
            "baled_loads": len(changed.lots),
            "cleared_t": cleared / 1000,
            "left_t": (day.requested_kg - cleared) / 1000,
            "travel_km": round(plan.distance_m / 1000, 1),
            "hire_inr": trucks * TRUCK_INR + balers * BALER_INR,
            "proven_best": plan.proven_best,
        })
    today = rows[0]["cleared_t"]
    for row in rows:
        row["extra_t"] = round(row["cleared_t"] - today, 3)
        row["extra_income_inr"] = round(row["extra_t"] * OFFERS[DIRECT].net_per_t)
        row["extra_made_inr"] = row["extra_income_inr"] - row["hire_inr"]
        row["inr_per_extra_t"] = round(row["hire_inr"] / row["extra_t"]) if row["extra_t"] > 0 else None
    return rows

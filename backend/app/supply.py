"""Straw becoming available through the season, against what buyers could take.

A field's straw counts once, on the first image where it looks harvested. It is set
against the buyers' daily capacity times the days since the image before, as if they
took straw every one of those days. Both are loaded tonnes, water included. They are estimates from field area, the buyers
are invented, and the square covers only part of what a real buyer would draw on.
"""

from datetime import date

from .pickup_plan import pickup_day
from .stages import HARVESTED, MAX_HAZE
from .straw import estimate, loaded_kg


def daily_capacity_kg() -> int:
    """What the mock buyers can take in one pickup day, from the pickup planner itself."""
    return sum(buyer.capacity_kg for buyer in pickup_day(()).buyers)


def supply(dates, haze, fields, labels, capacity_kg: int) -> list[dict]:
    """One row for each clear image after the first: new straw, and the buyers' room."""
    days = [date.fromisoformat(d) for d in dates]
    first_cut = {}
    for field in fields:
        stages_of_field = labels[field.id]
        if HARVESTED in stages_of_field:
            first_cut.setdefault(stages_of_field.index(HARVESTED), []).append(estimate(field.hectares))
    rows = []
    previous = 0
    for i in range(1, len(days)):
        if haze[i] > MAX_HAZE:
            continue
        new = first_cut.get(i, [])
        span = (days[i] - days[previous]).days
        rows.append({
            "date": dates[i],
            "days": span,
            "low_t": round(loaded_kg(sum(e.low_kg for e in new)) / 1000),
            "likely_t": round(loaded_kg(sum(e.likely_kg for e in new)) / 1000),
            "high_t": round(loaded_kg(sum(e.high_kg for e in new)) / 1000),
            "capacity_t": round(capacity_kg * span / 1000),
        })
        previous = i
    return rows

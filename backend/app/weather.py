"""Real rain forecast for the Sangrur area, from Open-Meteo (free, no key, CC BY 4.0).

Only the town's coordinates are sent. The answer is kept for an hour. If the service does
not answer, we say so and never make up a forecast.

The service gives rain for every hour of seven days. We add the hours up into the parts of a
working day: the night before, the four truck blocks (the first is assumed to start at 6 in the
morning) and the evening after.
"""

import json
import time
import urllib.request

PLACE = (30.25, 75.85)
URL = (
    "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}"
    "&hourly=precipitation_probability,precipitation&timezone=Asia%2FKolkata&forecast_days=7"
).format(*PLACE)
KEEP_S, RETRY_S = 3600, 60  # after a failure, try again sooner
RAIN_CHANCE, RAIN_MM = 50, 0.5  # our limits for calling one part of a day wet
EVENING = 5
# Part 0 is before the first block, 1 to 4 are the truck blocks, 5 is after the last one.
PARTS = ((0, range(0, 6)), (1, range(6, 9)), (2, range(9, 12)), (3, range(12, 15)), (4, range(15, 18)), (EVENING, range(18, 24)))

_saved: dict = {"until": 0.0, "days": None}


def is_wet(part: dict) -> bool:
    return part["chance_pct"] >= RAIN_CHANCE and part["mm"] >= RAIN_MM


def read(reply: dict) -> list[dict]:
    """The service's hourly answer as days with six parts each. A day with a missing hour is left out."""
    hourly = reply["hourly"]
    by_day: dict[str, dict[int, tuple]] = {}
    for when, chance, mm in zip(hourly["time"], hourly["precipitation_probability"], hourly["precipitation"]):
        by_day.setdefault(when[:10], {})[int(when[11:13])] = (chance, mm)
    days = []
    for date, hours in sorted(by_day.items()):
        if any(None in hours.get(hour, (None,)) for hour in range(24)):
            continue
        parts = []
        for number, span in PARTS:
            part = {"part": number, "chance_pct": max(hours[h][0] for h in span), "mm": round(sum(hours[h][1] for h in span), 1)}
            parts.append({**part, "wet": is_wet(part)})
        days.append({
            "date": date,
            "chance_pct": max(part["chance_pct"] for part in parts),
            "mm": round(sum(mm for _, mm in hours.values()), 1),
            "wet": any(part["wet"] for part in parts),
            "parts": parts,
        })
    return days


def download() -> list[dict]:
    with urllib.request.urlopen(URL, timeout=6) as reply:
        return read(json.load(reply))


def forecast(now: float | None = None) -> list[dict] | None:
    """The next seven days, or None when the service cannot be reached."""
    now = time.time() if now is None else now
    if now >= _saved["until"]:
        try:
            _saved.update(days=download() or None, until=now + KEEP_S)
        except (OSError, ValueError, KeyError, TypeError):
            _saved.update(days=None, until=now + RETRY_S)
    return _saved["days"]

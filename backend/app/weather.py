"""Real rain forecast for the Sangrur area, from Open-Meteo (free, no key, CC BY 4.0).

Only the town's coordinates are sent. The answer is kept for an hour. If the service does
not answer, we say so and never make up a forecast.
"""

import json
import time
import urllib.request

PLACE = (30.25, 75.85)
URL = (
    "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}"
    "&daily=precipitation_probability_max,precipitation_sum&timezone=Asia%2FKolkata&forecast_days=2"
).format(*PLACE)
KEEP_S, RETRY_S = 3600, 60  # after a failure, try again sooner
RAIN_CHANCE, RAIN_MM = 50, 2.0  # our limits for "rain is coming"

_saved: dict = {"until": 0.0, "days": None}


def download() -> list[dict]:
    with urllib.request.urlopen(URL, timeout=6) as reply:
        daily = json.load(reply)["daily"]
    return [
        {"date": day, "chance_pct": chance, "mm": mm}
        for day, chance, mm in zip(daily["time"], daily["precipitation_probability_max"], daily["precipitation_sum"])
        if chance is not None and mm is not None
    ]


def forecast(now: float | None = None) -> list[dict] | None:
    """Today and tomorrow, or None when the service cannot be reached."""
    now = time.time() if now is None else now
    if now >= _saved["until"]:
        try:
            _saved.update(days=download() or None, until=now + KEEP_S)
        except (OSError, ValueError, KeyError):
            _saved.update(days=None, until=now + RETRY_S)
    return _saved["days"]


def is_wet(day: dict) -> bool:
    return day["chance_pct"] >= RAIN_CHANCE and day["mm"] >= RAIN_MM

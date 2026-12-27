"""Which farmers to call first: the fields marked maturing on a date, largest first.

"Maturing" is a satellite sign, not a confirmed harvest, so this is a list of people
to ask. Nothing here books a pickup.
"""

from .pickups import centre
from .stages import MATURING, Season
from .straw import estimate

COLUMNS = ("order", "field", "hectares", "dry_straw_t_low", "dry_straw_t_likely", "dry_straw_t_high", "latitude", "longitude")


def visit_rows(season: Season, stage_of: dict[str, list[str]], date: str) -> list[list]:
    image = season.dates.index(date)
    fields = [f for f in season.fields if stage_of[f.id][image] == MATURING]
    fields.sort(key=lambda f: (-f.hectares, f.id))
    rows = []
    for order, field in enumerate(fields, 1):
        straw, place = estimate(field.hectares), centre(field)
        rows.append([
            order, field.id, field.hectares,
            round(straw.low_kg / 1000, 1), round(straw.likely_kg / 1000, 1), round(straw.high_kg / 1000, 1),
            round(place.lat, 5), round(place.lon, 5),
        ])
    return rows

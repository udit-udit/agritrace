"""Crop stage of each field on each satellite date, from simple rules.

NDVI says how green a field is and NDMI how moist, both in hundredths. The stage on a
date uses that date and earlier ones only, never later images. Our outlines were drawn
once from the whole season, but the stage rules never look ahead.

    growing    still at least 85% as green as the greenest it has been
    maturing   clearly less green, but the crop is still standing: time to ask the farmer
    harvested  not green and dry
    next crop  green again after a harvest
    unknown    too hazy, no crop seen yet, or the two signals disagree

A satellite cannot tell that straw is ready to collect. Only the farmer can confirm that.
"""

import json
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

FOLDER = Path(__file__).resolve().parents[1] / "data" / "satellite"

GROWING, MATURING, HARVESTED = "growing", "maturing", "harvested"
NEXT_CROP, UNKNOWN = "next crop", "unknown"
STAGES = (GROWING, MATURING, HARVESTED, NEXT_CROP, UNKNOWN)

MAX_HAZE = 0.08
CROP_PEAK = 60  # a field must have been this green before we call it a crop
STILL_GREEN = 0.85  # share of its own peak
# On 28 October, with harvest half done, moisture splits the fields into two groups,
# around -8 (cut) and +18 (standing), with few in between.
LOW_NDVI = 40
DRY_NDMI = 5
REGROWTH = 10  # rise above the barest point since harvest
REGROWTH_NDVI = 25


@dataclass(frozen=True)
class Field:
    id: str
    hectares: float
    outline: tuple[tuple[float, float], ...]  # latitude, longitude corners
    ndvi: tuple[int | None, ...]  # one value per image; None where the ground was hidden
    ndmi: tuple[int | None, ...]


@dataclass(frozen=True)
class Season:
    dates: tuple[str, ...]
    haze: tuple[float, ...]
    corners: tuple[tuple[float, float], ...]  # south-west and north-east of the photos
    source: str
    fields: tuple[Field, ...]


def stages(ndvi, ndmi, haze) -> list[str]:
    """The stage on every date. Each step sees only what came before it."""
    result = []
    peak = 0
    barest = None  # lowest greenness since harvest; None while the crop still stands
    for green, moist, haze_now in zip(ndvi, ndmi, haze, strict=True):
        if green is None or moist is None or haze_now > MAX_HAZE:
            result.append(UNKNOWN)
            continue
        if barest is not None:
            barest = min(barest, green)
            regrown = green >= max(barest + REGROWTH, REGROWTH_NDVI)
            result.append(NEXT_CROP if regrown else HARVESTED)
            continue
        peak = max(peak, green)
        low, dry = green < LOW_NDVI, moist < DRY_NDMI
        if peak < CROP_PEAK or low != dry:
            result.append(UNKNOWN)
        elif low and dry:
            barest = green
            result.append(HARVESTED)
        else:
            result.append(GROWING if green >= STILL_GREEN * peak else MATURING)
    return result


@lru_cache
def load_season() -> Season:
    details = json.loads((FOLDER / "images.json").read_text())
    saved = json.loads((FOLDER / "fields.json").read_text())
    return Season(
        dates=tuple(image["date"] for image in details["images"]),
        haze=tuple(image["haze"] for image in details["images"]),
        corners=tuple(map(tuple, details["corners"])),
        source=details["source"],
        fields=tuple(
            Field(
                f["id"], f["hectares"], tuple(map(tuple, f["outline"])),
                tuple(f["ndvi"]), tuple(f["ndmi"]),
            )
            for f in saved["fields"]
        ),
    )


@lru_cache
def season_stages() -> dict[str, list[str]]:
    season = load_season()
    return {f.id: stages(f.ndvi, f.ndmi, season.haze) for f in season.fields}


def main() -> None:
    """Print how many hectares are in each stage on each date."""
    season = load_season()
    print(f"{'date':12}" + "".join(f"{stage:>11}" for stage in STAGES) + "   hectares")
    for i, day in enumerate(season.dates):
        area = Counter()
        for field in season.fields:
            area[season_stages()[field.id][i]] += field.hectares
        print(f"{day:12}" + "".join(f"{area[stage]:11.0f}" for stage in STAGES))


if __name__ == "__main__":
    main()

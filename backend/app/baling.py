"""When straw that is cut but not yet baled could be on a truck. All rates are assumed.

    rake       2 hectares an hour, by the farmer, so every field rakes at once
    travel     1 hour for a baler to reach the field and set up
    bale       4 tonnes an hour, one field at a time on each baler
    check+load 2 hours from the last bale of a load to the truck leaving

The day has 4 blocks of 3 hours, so a load that is ready after 7 hours can leave in
block 4 (hours 9 to 12), not in block 3 (hours 6 to 9): a truck needs the straw when its
block starts. A large field's first loads can leave while the rest is still being baled.
"""

from dataclasses import dataclass
from math import ceil

BALERS = 2
RAKE_HA_PER_H = 2.0
TRAVEL_H = 1.0
BALE_KG_PER_H = 4000
CHECK_AND_LOAD_H = 2.0
BLOCK_H = 3


@dataclass(frozen=True)
class Job:
    hectares: float
    loads_kg: tuple[int, ...]


def ready_hours(jobs: list[Job], balers: int = BALERS) -> list[list[float]]:
    """For each job in turn, the hour at which each of its loads can leave the field.

    Jobs are served in the order given, each by the baler that is free first.
    """
    free = [0.0] * balers
    result = []
    for job in jobs:
        baler = free.index(min(free))
        time = max(job.hectares / RAKE_HA_PER_H, free[baler] + TRAVEL_H)
        hours = []
        for kg in job.loads_kg:
            time += kg / BALE_KG_PER_H
            hours.append(time + CHECK_AND_LOAD_H)
        free[baler] = time
        result.append(hours)
    return result


def first_block_after(hour: float) -> int:
    """The first block that starts once the load is ready."""
    return ceil(hour / BLOCK_H - 1e-9) + 1

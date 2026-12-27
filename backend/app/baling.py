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


@dataclass(frozen=True)
class Booking:
    """One field's turn on a baler, in hours from the start of the day."""

    baler: int
    start: float  # when the baler sets off
    end: float
    ready: tuple[float, ...]  # when each load can leave


def work(time: float, hours: float, busy: frozenset[int]) -> float:
    """When a task ends if the baler stops during every block its owner has kept."""
    while hours > 1e-9:
        block = int(time // BLOCK_H + 1e-9) + 1
        end = block * BLOCK_H
        if block in busy:
            time = end
            continue
        step = min(hours, end - time)
        time, hours = time + step, hours - step
    return time


def book(jobs: list[Job], balers: int = BALERS, busy: tuple[frozenset[int], ...] = ()) -> list[Booking]:
    """Give each job in turn to the baler that would finish it first.

    busy holds, for each baler, the blocks its owner needs it. Work stops then and goes on after.
    """
    kept = [busy[n] if n < len(busy) else frozenset() for n in range(balers)]
    free = [0.0] * balers
    result = []
    for job in jobs:
        options = []
        for baler in range(balers):
            start = free[baler]
            while int(start // BLOCK_H) + 1 in kept[baler]:  # it cannot set off in the owner's time
                start = (int(start // BLOCK_H) + 1) * BLOCK_H
            time = max(job.hectares / RAKE_HA_PER_H, work(start, TRAVEL_H, kept[baler]))
            ready = []
            for kg in job.loads_kg:
                time = work(time, kg / BALE_KG_PER_H, kept[baler])
                ready.append(time + CHECK_AND_LOAD_H)
            options.append((time, free[baler], Booking(baler, start, time, tuple(ready))))
        time, _, booking = min(options, key=lambda option: (round(option[0], 6), option[1], option[2].baler))
        free[booking.baler] = time
        result.append(booking)
    return result


def ready_hours(jobs: list[Job], balers: int = BALERS) -> list[list[float]]:
    """For each job in turn, the hour at which each of its loads can leave the field."""
    return [list(booking.ready) for booking in book(jobs, balers)]


def first_block_after(hour: float) -> int:
    """The first block that starts once the load is ready."""
    return ceil(hour / BLOCK_H - 1e-9) + 1

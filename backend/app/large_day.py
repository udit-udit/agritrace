"""Can the planner handle 100 farms? Five invented days with 100 farms and 20 trucks.

Run from the backend folder: python -m app.large_day

The results are saved, because one day takes about half a minute to plan: too long to make
someone wait on a free server.
"""

import json
import time
from concurrent.futures import ProcessPoolExecutor
from random import Random

from .baseline import deadline_first, nearest_first
from .benchmark import RESULTS
from .checker import find_problems
from .geo import trip_table
from .models import Buyer, Lot, Place, Scenario, Truck
from .planner import optimise
from .random_days import BLOCKS, YARD

FARMS, TRUCKS, DAYS = 100, 20, 5
SECONDS_PER_GOAL = 10


def large_day(seed: int) -> Scenario:
    rng = Random(seed)

    def somewhere() -> Place:
        return Place(round(YARD.lat + rng.uniform(-0.22, 0.22), 4), round(YARD.lon + rng.uniform(-0.22, 0.22), 4))

    lots = []
    for n in range(1, FARMS + 1):
        first = rng.choice(BLOCKS)
        last = min(BLOCKS[-1], first + rng.randint(0, 2))
        lots.append(Lot(f"S{n:03}", f"Farm {n}", rng.randrange(2000, 6001, 100), first, last, somewhere()))
    trucks = tuple(Truck(f"T{n}", rng.choice((4000, 6000, 8000)), frozenset(BLOCKS)) for n in range(1, TRUCKS + 1))
    total = sum(lot.mass_kg for lot in lots)
    buyers = tuple(
        Buyer(f"B{n}", f"Buyer {n}", round(total * 0.3 / 100) * 100, somewhere(), round(total * 0.15 / 100) * 100)
        for n in (1, 2, 3)
    )
    return Scenario(f"{FARMS} farms, day {seed}", BLOCKS, tuple(lots), trucks, buyers, trip_table(YARD, tuple(lots), buyers), YARD)


def run(seed: int) -> dict:
    day = large_day(seed)
    plans = {"manual": nearest_first(day), "deadline": deadline_first(day)}
    started = time.time()
    start = min(plans.values(), key=lambda plan: plan.missed_kg)
    plans["optimised"] = optimise(day, seconds_per_goal=SECONDS_PER_GOAL, start=start.trips)
    seconds = round(time.time() - started)
    for plan in plans.values():
        problems = find_problems(day, plan)
        if problems:
            raise RuntimeError(f"Day {seed}, {plan.method}: {'; '.join(problems)}")
    return {
        "day": seed,
        "asked_t": day.requested_kg / 1000,
        "seconds": seconds,
        "proven_best": plans["optimised"].proven_best,
        **{name: {"left_t": plan.missed_kg / 1000, "km": round(plan.distance_m / 1000)} for name, plan in plans.items()},
    }


def main() -> None:
    with ProcessPoolExecutor(DAYS) as pool:
        days = list(pool.map(run, range(1, DAYS + 1)))
    saved = {"simulated": True, "farms": FARMS, "trucks": TRUCKS, "days": days}
    (RESULTS / "large_day.json").write_text(json.dumps(saved, indent=1) + "\n")
    for row in days:
        print(row)


if __name__ == "__main__":
    main()

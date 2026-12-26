"""Break one truck on each random day and measure the repair:
python -m app.breakdown_benchmark --days 500

The truck and the block are drawn at random from the seed of the day, all equally
likely. Every day is kept. Results go to results/breakdowns.json and breakdowns.csv.
"""

import argparse
import csv
import json
from concurrent.futures import ProcessPoolExecutor
from random import Random
from statistics import mean

from .benchmark import RESULTS, SECONDS_PER_GOAL, mean_range
from .buyers import buyer_results
from .checker import find_repair_problems
from .models import Scenario
from .planner import optimise
from .random_days import random_day
from .repair import Breakdown, repair


def random_breakdown(day: Scenario, seed: int) -> Breakdown:
    rng = Random(f"breakdown {seed}")
    return Breakdown(rng.choice(day.trucks).id, rng.choice(day.blocks))


def measure(seed: int) -> dict:
    day = random_day(seed)
    breakdown = random_breakdown(day, seed)
    morning = optimise(day, SECONDS_PER_GOAL)
    result = repair(day, morning, breakdown, seconds_per_goal=SECONDS_PER_GOAL)
    collected = {trip.lot_id for trip in result.repaired.trips}

    def orders_met(plan):
        return sum(buyer.short_kg == 0 for buyer in buyer_results(day, plan))

    return {
        "seed": seed,
        "truck": breakdown.truck_id,
        "block": breakdown.block,
        "trips_lost": len(result.lost),
        "morning_missed_kg": morning.missed_kg,
        "nothing_missed_kg": result.do_nothing.missed_kg,
        "repaired_missed_kg": result.repaired.missed_kg,
        "nothing_m": result.do_nothing.distance_m,
        "repaired_m": result.repaired.distance_m,
        "promised": len(result.promised),
        "kept": len(result.kept),
        # Farms whose own truck was fine but which the repair no longer visits.
        "promised_dropped": sum(trip.lot_id not in collected for trip in result.promised),
        "buyers": len(day.buyers),
        "nothing_orders_met": orders_met(result.do_nothing),
        "repaired_orders_met": orders_met(result.repaired),
        "proven_best": morning.proven_best and result.repaired.proven_best,
        "problems": len(
            find_repair_problems(day, morning, result.repaired, breakdown.truck_id, breakdown.block)
        ),
    }


def percent(part: float, whole: float) -> float | None:
    return round(100 * part / whole, 1) if whole else None


def summarise(rows: list[dict]) -> dict:
    def total(key: str) -> int:
        return sum(row[key] for row in rows)

    saved_t = [(r["nothing_missed_kg"] - r["repaired_missed_kg"]) / 1000 for r in rows]
    cost_kg = total("nothing_missed_kg") - total("morning_missed_kg")
    low, high = mean_range(saved_t)
    return {
        "simulated": True,
        "days": len(rows),
        "days_with_a_lost_trip": sum(r["trips_lost"] > 0 for r in rows),
        "mean_missed_t": {
            name: round(total(f"{name}_missed_kg") / len(rows) / 1000, 2)
            for name in ("morning", "nothing", "repaired")
        },
        "mean_saved_t": round(mean(saved_t), 2),
        "mean_saved_95_range_t": [round(low, 2), round(high, 2)],
        # Add the tonnes first and divide once, so tiny losses do not count as much as big ones.
        "recovery_pct": percent(sum(saved_t) * 1000, cost_kg),
        "days_better": sum(s > 0 for s in saved_t),
        "days_equal": sum(s == 0 for s in saved_t),
        "days_worse": sum(s < 0 for s in saved_t),
        "mean_extra_km": round((total("repaired_m") - total("nothing_m")) / len(rows) / 1000, 1),
        "orders_met_pct": {
            "nothing": percent(total("nothing_orders_met"), total("buyers")),
            "repaired": percent(total("repaired_orders_met"), total("buyers")),
        },
        "promised_trips": total("promised"),
        "promised_kept_pct": percent(total("kept"), total("promised")),
        "promised_dropped_pct": percent(total("promised_dropped"), total("promised")),
        "days_proven_best": sum(r["proven_best"] for r in rows),
        "days_failing_checker": sum(r["problems"] > 0 for r in rows),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Measure breakdown repairs on many random days")
    parser.add_argument("--days", type=int, default=500)
    parser.add_argument("--workers", type=int, default=4)
    options = parser.parse_args()

    with ProcessPoolExecutor(options.workers) as pool:
        rows = list(pool.map(measure, range(1, options.days + 1)))
    summary = summarise(rows)

    RESULTS.mkdir(exist_ok=True)
    with open(RESULTS / "breakdowns.csv", "w", newline="") as file:
        writer = csv.DictWriter(file, rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    (RESULTS / "breakdowns.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

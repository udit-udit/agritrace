"""Compare both schedules on many random days: python -m app.benchmark --days 500

Every seed from 1 to the number of days is used and nothing is left out. The
summary goes to results/benchmark.json and the raw rows to results/benchmark.csv.
"""

import argparse
import csv
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from random import Random
from statistics import mean, median
from time import perf_counter

from .baseline import nearest_first
from .buyers import buyer_results
from .checker import find_problems
from .planner import most_collectable_kg, optimise
from .random_days import random_day

RESULTS = Path(__file__).resolve().parent.parent / "results"
SECONDS_PER_GOAL = 5


def measure(seed: int) -> dict:
    """Run both schedules on one random day."""
    day = random_day(seed)
    manual = nearest_first(day)
    start = perf_counter()
    planned = optimise(day, SECONDS_PER_GOAL)
    seconds = perf_counter() - start
    manual_buyers, planned_buyers = buyer_results(day, manual), buyer_results(day, planned)
    return {
        "seed": seed,
        "lots": len(day.lots),
        "truck_slots": sum(len(truck.blocks) for truck in day.trucks),
        "requested_kg": day.requested_kg,
        "buyers_accept_kg": most_collectable_kg(day),
        "manual_missed_kg": manual.missed_kg,
        "optimised_missed_kg": planned.missed_kg,
        "manual_m": manual.distance_m,
        "optimised_m": planned.distance_m,
        "buyers": len(day.buyers),
        "buyers_capacity_kg": sum(buyer.capacity_kg for buyer in day.buyers),
        "manual_orders_met": sum(b.short_kg == 0 for b in manual_buyers),
        "optimised_orders_met": sum(b.short_kg == 0 for b in planned_buyers),
        "manual_short_kg": sum(b.short_kg for b in manual_buyers),
        "optimised_short_kg": sum(b.short_kg for b in planned_buyers),
        "proven_best": planned.proven_best,
        "problems": len(find_problems(day, manual)) + len(find_problems(day, planned)),
        "solve_seconds": round(seconds, 3),
    }


def percentile(values: list[float], share: float) -> float:
    ordered = sorted(values)
    return ordered[round(share * (len(ordered) - 1))]


def mean_range(values: list[float], repeats: int = 2000) -> tuple[float, float]:
    """95% bootstrap interval for the mean: resample the days and see how it moves."""
    rng = Random(1)
    means = [mean(rng.choices(values, k=len(values))) for _ in range(repeats)]
    return percentile(means, 0.025), percentile(means, 0.975)


def summarise(rows: list[dict]) -> dict:
    """Paired comparison: both schedules face the same day, so subtract day by day."""
    saved_t = [(r["manual_missed_kg"] - r["optimised_missed_kg"]) / 1000 for r in rows]
    extra_km = [(r["optimised_m"] - r["manual_m"]) / 1000 for r in rows]
    requested = sum(r["requested_kg"] for r in rows)
    buyers = sum(r["buyers"] for r in rows)
    capacity = sum(r["buyers_capacity_kg"] for r in rows)

    def method(name: str) -> dict:
        missed = [r[f"{name}_missed_kg"] for r in rows]
        collected = requested - sum(missed)
        metres = sum(r[f"{name}_m"] for r in rows)
        return {
            "mean_missed_t": round(mean(missed) / 1000, 2),
            "median_missed_t": round(median(missed) / 1000, 2),
            "p95_missed_t": round(percentile(missed, 0.95) / 1000, 2),
            "missed_share_pct": round(100 * sum(missed) / requested, 1),
            "nothing_missed_days": sum(m == 0 for m in missed),
            "mean_travel_km": round(metres / len(rows) / 1000, 1),
            "km_per_tonne": round(metres / collected, 2) if collected else None,
            "buyer_orders_met_pct": round(100 * sum(r[f"{name}_orders_met"] for r in rows) / buyers, 1),
            "days_every_order_met": sum(r[f"{name}_short_kg"] == 0 for r in rows),
            "mean_order_shortfall_t": round(mean(r[f"{name}_short_kg"] for r in rows) / 1000, 2),
            "buyer_capacity_used_pct": round(100 * collected / capacity, 1),
        }

    low, high = mean_range(saved_t)
    seconds = [r["solve_seconds"] for r in rows]
    return {
        "simulated": True,
        "days": len(rows),
        "lots": sum(r["lots"] for r in rows),
        "buyers": buyers,
        "manual": method("manual"),
        "optimised": method("optimised"),
        "saved_t": {
            "mean": round(mean(saved_t), 2),
            "mean_95_range": [round(low, 2), round(high, 2)],
            "median": round(median(saved_t), 2),
            "best_day": round(max(saved_t), 2),
            "worst_day": round(min(saved_t), 2),
        },
        "days_less_missed": sum(s > 0 for s in saved_t),
        "days_equal_missed": sum(s == 0 for s in saved_t),
        "days_more_missed": sum(s < 0 for s in saved_t),
        "mean_extra_km": round(mean(extra_km), 1),
        "days_equal_missed_and_shorter": sum(s == 0 and k < 0 for s, k in zip(saved_t, extra_km)),
        "days_equal_missed_and_longer": sum(s == 0 and k > 0 for s, k in zip(saved_t, extra_km)),
        "days_proven_best": sum(r["proven_best"] for r in rows),
        "days_failing_checker": sum(r["problems"] > 0 for r in rows),
        "solve_seconds": {"median": median(seconds), "p95": percentile(seconds, 0.95), "max": max(seconds)},
    }


def by_load(rows: list[dict]) -> dict:
    """Split the days by how busy the trucks are: lots per available truck trip."""
    groups = {"spare trucks (under 1 lot per trip)": [], "busy trucks (1 or more lots per trip)": []}
    quiet, busy = groups.values()
    for row in rows:
        (quiet if row["lots"] < row["truck_slots"] else busy).append(row)
    return {
        name: {
            "days": len(group),
            "manual_missed_share_pct": share(group, "manual_missed_kg"),
            "optimised_missed_share_pct": share(group, "optimised_missed_kg"),
        }
        for name, group in groups.items()
        if group
    }


def share(rows: list[dict], key: str) -> float:
    return round(100 * sum(r[key] for r in rows) / sum(r["requested_kg"] for r in rows), 1)


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare schedules on many random days")
    parser.add_argument("--days", type=int, default=500)
    parser.add_argument("--workers", type=int, default=4)
    options = parser.parse_args()

    with ProcessPoolExecutor(options.workers) as pool:
        rows = list(pool.map(measure, range(1, options.days + 1)))
    summary = summarise(rows) | {"by_load": by_load(rows)}

    RESULTS.mkdir(exist_ok=True)
    with open(RESULTS / "benchmark.csv", "w", newline="") as file:
        writer = csv.DictWriter(file, rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    (RESULTS / "benchmark.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

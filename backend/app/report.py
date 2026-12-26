"""Compare manual and optimised schedules in the terminal: python -m app.report sangrur"""

import argparse

from .baseline import nearest_first
from .buyers import buyer_results
from .checker import find_problems
from .models import Plan, Scenario
from .planner import optimise
from .scenarios import SCENARIOS


def describe(day: Scenario, plan: Plan) -> str:
    villages = {lot.id: lot.village for lot in day.lots}
    lines = [f"{day.name} (simulated) - {plan.method}", ""]
    lines.append(f"{'Block':<7}{'Truck':<7}{'Lot':<6}{'Village':<14}{'Buyer':<8}{'Tonnes':>7}{'Km':>8}")
    for trip in sorted(plan.trips, key=lambda t: (t.block, t.truck_id)):
        lines.append(
            f"{trip.block:<7}{trip.truck_id:<7}{trip.lot_id:<6}{villages[trip.lot_id]:<14}"
            f"{trip.buyer_id:<8}{trip.mass_kg / 1000:>7.1f}{trip.distance_m / 1000:>8.1f}"
        )
    taken = {trip.lot_id for trip in plan.trips}
    missed = [f"{lot.id} {lot.village}" for lot in day.lots if lot.id not in taken]
    lines += [
        "",
        f"Requested   {plan.requested_kg / 1000:.1f} t",
        f"Collected   {plan.collected_kg / 1000:.1f} t",
        f"Uncollected {plan.missed_kg / 1000:.1f} t ({', '.join(missed) or 'none'})",
        f"Travel      {plan.distance_m / 1000:.1f} km",
    ]
    return "\n".join(lines)


def km_per_tonne(plan: Plan) -> float | None:
    """Metres per kilogram equals kilometres per tonne. None if nothing was collected."""
    return plan.distance_m / plan.collected_kg if plan.collected_kg else None


def compare(day: Scenario, manual: Plan, planned: Plan) -> str:
    """Side-by-side result. Refuses to report on a schedule that breaks a limit."""
    for plan in (manual, planned):
        problems = find_problems(day, plan)
        if problems:
            raise ValueError(f"{plan.method} schedule is not valid: {'; '.join(problems)}")

    rows = [
        ("Collected (t)", manual.collected_kg / 1000, planned.collected_kg / 1000, 1),
        ("Uncollected (t)", manual.missed_kg / 1000, planned.missed_kg / 1000, 1),
        ("Travel (km)", manual.distance_m / 1000, planned.distance_m / 1000, 1),
        ("Km per tonne", km_per_tonne(manual), km_per_tonne(planned), 2),
    ]
    lines = [f"{'':<17}{'Manual':>10}{'Optimised':>11}{'Change':>10}"]
    for label, before, after, places in rows:
        old, new = (f"{v:.{places}f}" if v is not None else "n/a" for v in (before, after))
        change = "n/a" if None in (before, after) else f"{after - before:+.{places}f}"
        lines.append(f"{label:<17}{old:>10}{new:>11}{change:>10}")
    lines += ["", f"{'Buyer':<9}{'Needs':>7}{'Takes up to':>13}{'Manual':>9}{'Optimised':>11}   (tonnes)"]
    for buyer, before, after in zip(day.buyers, buyer_results(day, manual), buyer_results(day, planned)):
        lines.append(
            f"{buyer.id:<9}{buyer.minimum_kg / 1000:>7.1f}{buyer.capacity_kg / 1000:>13.1f}"
            f"{before.delivered_kg / 1000:>9.1f}{after.delivered_kg / 1000:>11.1f}"
        )
        if after.short_kg:
            lines.append(f"  Warning: {buyer.id} will be {after.short_kg / 1000:.1f} t below its minimum order")
    quality = "proven best for this model" if planned.proven_best else "best found in the time limit"
    lines += ["", f"Both schedules passed the checker. Optimised schedule: {quality}."]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare schedules for a simulated day")
    parser.add_argument("scenario", choices=SCENARIOS, nargs="?", default="five-farms")
    day = SCENARIOS[parser.parse_args().scenario]()
    manual, planned = nearest_first(day), optimise(day)
    summary = compare(day, manual, planned)
    print(describe(day, manual), describe(day, planned), summary, sep="\n\n\n")


if __name__ == "__main__":
    main()

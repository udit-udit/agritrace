"""Print a schedule in the terminal: python -m app.report five-farms"""

import argparse

from .baseline import nearest_first
from .models import Plan, Scenario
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


def main() -> None:
    parser = argparse.ArgumentParser(description="Show the manual schedule for a simulated day")
    parser.add_argument("scenario", choices=SCENARIOS, nargs="?", default="five-farms")
    day = SCENARIOS[parser.parse_args().scenario]()
    print(describe(day, nearest_first(day)))


if __name__ == "__main__":
    main()

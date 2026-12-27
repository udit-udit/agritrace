"""How evenly a schedule serves the villages.

    share of village v = tonnes collected from v / tonnes v asked for

A plan can collect a lot in total and still leave one village with nothing. The fair
plan raises the smallest share, but only after uncollected straw and buyer shortfall
are as low as they can be, so it never trades straw for fairness.
"""

from collections import Counter

from .models import Plan, Scenario
from .planner import optimise


def village_service(day: Scenario, plan: Plan) -> list[dict]:
    """Asked and collected for each village, in the order villages appear in the day."""
    taken = {trip.lot_id for trip in plan.trips}
    asked, served = Counter(), Counter()
    for lot in day.lots:
        asked[lot.village] += lot.mass_kg
        served[lot.village] += lot.mass_kg if lot.id in taken else 0
    return [
        {"village": v, "asked_t": asked[v] / 1000, "served_t": served[v] / 1000, "share_pct": round(100 * served[v] / asked[v])}
        for v in asked
    ]


def worst_share_pct(day: Scenario, plan: Plan) -> int:
    return min(row["share_pct"] for row in village_service(day, plan))


def fair_plan(day: Scenario, best: Plan, seconds_per_goal: float = 10) -> Plan:
    """The fair version of the optimised plan. With nothing left out, every share is already full."""
    if best.missed_kg == 0:
        return best
    return optimise(day, seconds_per_goal=seconds_per_goal, start=best.trips, fair=True)

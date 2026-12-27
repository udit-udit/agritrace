"""How well does a plan hold up when things go wrong, if nobody replans?

Each plan faces the same 1,000 simulated days. The chances are assumed, not measured:

    a truck breaks down       10% for each truck, from a random block to the end of the day
    a farm is not ready       10% for each load: it cannot leave in the first block of its window
    rain stops all work        5% for each block, the same for every farm and truck

A trip that is hit fails, and its straw stays in the field. From the straw left on each day
we report the average, the average of the worst fifth of days, and how often something
planned fails. The average alone would hide the bad days.
"""

from functools import lru_cache
from random import Random

from .models import Plan, Scenario

SCENARIOS = 1000
BREAKDOWN, NOT_READY, RAIN = 0.10, 0.10, 0.05
SEED = 11


@lru_cache(maxsize=20)
def draws(trucks: tuple[str, ...], lots: tuple[str, ...], blocks: tuple[int, ...]) -> tuple:
    """For each simulated day: when each broken truck stops, the late loads and the rainy blocks."""
    rng = Random(SEED)
    days = []
    for _ in range(SCENARIOS):
        broken = {}
        for truck in trucks:
            hit, block = rng.random() < BREAKDOWN, rng.choice(blocks)
            if hit:
                broken[truck] = block
        late = frozenset(lot for lot in lots if rng.random() < NOT_READY)
        rain = frozenset(block for block in blocks if rng.random() < RAIN)
        days.append((broken, late, rain))
    return tuple(days)


def summary(left_t: list[float]) -> tuple[float, float]:
    """Average straw left, and the average over the worst fifth of days."""
    worst = sorted(left_t, reverse=True)[: max(1, len(left_t) // 5)]
    return sum(left_t) / len(left_t), sum(worst) / len(worst)


def risk(day: Scenario, plan: Plan) -> dict:
    opens = {lot.id: lot.first_block for lot in day.lots}
    left, hurt = [], 0
    for broken, late, rain in draws(
        tuple(t.id for t in day.trucks), tuple(lot.id for lot in day.lots), tuple(day.blocks)
    ):
        failed = sum(
            trip.mass_kg
            for trip in plan.trips
            if trip.block in rain
            or trip.block >= broken.get(trip.truck_id, trip.block + 1)
            or (trip.lot_id in late and trip.block == opens[trip.lot_id])
        )
        hurt += failed > 0
        left.append((plan.missed_kg + failed) / 1000)
    average, worst = summary(left)
    return {"average_t": round(average, 1), "worst_fifth_t": round(worst, 1), "hurt_pct": round(100 * hurt / len(left))}

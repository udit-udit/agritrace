"""Random simulated days for testing the schedulers on many different cases.

The ranges below are invented, not measured from real farms. They were fixed
before any results were seen, and every seed is kept, good or bad.
"""

from dataclasses import replace
from random import Random

from .geo import trip_table
from .models import Buyer, Lot, Place, Scenario, Truck

BLOCKS = (1, 2, 3, 4)
YARD = Place(30.250, 75.850)


def random_day(seed: int) -> Scenario:
    rng = Random(seed)

    def somewhere() -> Place:
        """A point within about 25 km of the yard in each direction."""
        return Place(
            round(YARD.lat + rng.uniform(-0.22, 0.22), 4),
            round(YARD.lon + rng.uniform(-0.22, 0.22), 4),
        )

    trucks = tuple(
        Truck(f"T{n}", rng.choice((4000, 6000, 8000)), frozenset(BLOCKS))
        for n in range(1, rng.randint(2, 4) + 1)
    )
    # A lot never outweighs the largest truck, so every lot could be collected alone.
    heaviest = min(6000, max(truck.capacity_kg for truck in trucks))
    lots = []
    for n in range(1, rng.randint(8, 20) + 1):
        first = rng.choice(BLOCKS)
        last = min(BLOCKS[-1], first + rng.randint(0, 2))
        mass_kg = rng.randrange(2000, heaviest + 1, 100)
        lots.append(Lot(f"S{n:02}", f"Farm {n}", mass_kg, first, last, somewhere()))

    # Buyers together accept between 70% and 130% of the straw on offer.
    accepted_kg = sum(lot.mass_kg for lot in lots) * rng.uniform(0.7, 1.3)
    shares = [rng.uniform(1, 2) for _ in range(rng.randint(2, 3))]
    buyers = tuple(
        Buyer(f"B{n}", f"Buyer {n}", round(accepted_kg * share / sum(shares) / 100) * 100, somewhere())
        for n, share in enumerate(shares, start=1)
    )
    # Each buyer needs 30% to 70% of its capacity for the day to be worthwhile.
    buyers = tuple(
        replace(buyer, minimum_kg=round(buyer.capacity_kg * rng.uniform(0.3, 0.7) / 100) * 100)
        for buyer in buyers
    )
    return Scenario(
        name=f"Random day {seed}",
        blocks=BLOCKS,
        lots=tuple(lots),
        trucks=trucks,
        buyers=buyers,
        trip_m=trip_table(YARD, tuple(lots), buyers),
        yard=YARD,
    )

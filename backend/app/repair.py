"""Repair a plan after a truck breaks down part-way through the day.

Trips before the breakdown have already happened, so they are kept. Everything
after it becomes a smaller planning day, which the same optimiser solves.
"""

from dataclasses import dataclass, replace

from .models import Plan, Scenario, Trip, Truck
from .planner import optimise


@dataclass(frozen=True)
class Breakdown:
    """The truck is lost from the start of this block until the end of the day."""

    truck_id: str
    block: int


@dataclass(frozen=True)
class Repair:
    day: Scenario  # the whole day as it turned out, without the truck after it failed
    do_nothing: Plan  # the failed truck's remaining trips are simply cancelled
    repaired: Plan
    done: tuple[Trip, ...]  # finished before the breakdown
    lost: tuple[Trip, ...]  # planned trips that no longer have a truck
    promised: tuple[Trip, ...]  # later trips that could still go ahead as planned

    @property
    def kept(self) -> tuple[Trip, ...]:
        return tuple(trip for trip in self.promised if trip in self.repaired.trips)


def day_with_breakdown(day: Scenario, breakdown: Breakdown, spare: Truck | None = None) -> Scenario:
    """The full day, with the failed truck gone and an optional spare from that block on."""
    if breakdown.truck_id not in {truck.id for truck in day.trucks}:
        raise ValueError(f"No truck called {breakdown.truck_id}")
    if breakdown.block not in day.blocks:
        raise ValueError(f"Block {breakdown.block} is not part of this day")
    trucks = [
        replace(truck, blocks=frozenset(b for b in truck.blocks if b < breakdown.block))
        if truck.id == breakdown.truck_id
        else truck
        for truck in day.trucks
    ]
    if spare:
        trucks.append(replace(spare, blocks=frozenset(b for b in spare.blocks if b >= breakdown.block)))
    return replace(day, trucks=tuple(trucks))


def rest_of_day(day: Scenario, done: tuple[Trip, ...], first_block: int) -> Scenario:
    """What is still open: uncollected lots, later blocks and the buyers' remaining needs."""
    collected = {trip.lot_id for trip in done}
    received = {b.id: sum(t.mass_kg for t in done if t.buyer_id == b.id) for b in day.buyers}
    return replace(
        day,
        blocks=tuple(block for block in day.blocks if block >= first_block),
        lots=tuple(lot for lot in day.lots if lot.id not in collected),
        buyers=tuple(
            replace(
                buyer,
                capacity_kg=buyer.capacity_kg - received[buyer.id],
                minimum_kg=max(0, buyer.minimum_kg - received[buyer.id]),
            )
            for buyer in day.buyers
        ),
    )


def repair(
    day: Scenario,
    plan: Plan,
    breakdown: Breakdown,
    spare: Truck | None = None,
    seconds_per_goal: float = 10,
    keep_farms: bool = False,
) -> Repair:
    """Save the most straw or, with keep_farms, first keep every farm whose truck still works."""
    broken_day = day_with_breakdown(day, breakdown, spare)
    done = tuple(trip for trip in plan.trips if trip.block < breakdown.block)
    later = [trip for trip in plan.trips if trip.block >= breakdown.block]
    lost = tuple(trip for trip in later if trip.truck_id == breakdown.truck_id)
    promised = tuple(trip for trip in later if trip.truck_id != breakdown.truck_id)

    rest = optimise(
        rest_of_day(broken_day, done, breakdown.block),
        seconds_per_goal,
        promised=promised,
        keep_farms=keep_farms,
    )
    return Repair(
        day=broken_day,
        do_nothing=Plan("Do nothing", day.requested_kg, done + promised),
        repaired=Plan("Repaired", day.requested_kg, done + rest.trips, rest.proven_best),
        done=done,
        lost=lost,
        promised=promised,
    )

"""Schedule confirmed field pickups with the same optimiser and checker as the planning days.

The trucks, buyers and yard are the invented ones of the Sangrur day. Buyers have
no minimum order here, because a few farmers' requests are not a day's supply.
"""

from dataclasses import replace

from .bank import room_by_block
from .geo import trip_table
from .models import Buyer, Lot, Place, Plan, Scenario
from .offers import BANK
from .planner import optimise
from .scenarios import sangrur_day

SECONDS_PER_GOAL = 3
# Invented, like the two plants. It fills and empties as bank.py describes.
STRAW_BANK = Buyer(
    "BANK", "Straw bank (simulated)", room_by_block()[-1], Place(30.270, 75.830), channel=BANK, room_by_block=room_by_block()
)


def pickup_day(lots: tuple[Lot, ...]) -> Scenario:
    base = sangrur_day()
    buyers = tuple(replace(buyer, minimum_kg=0) for buyer in base.buyers)
    if any(lot.channel == BANK for lot in lots):
        buyers += (STRAW_BANK,)
    return Scenario(
        name="Field pickups",
        blocks=base.blocks,
        lots=lots,
        trucks=base.trucks,
        buyers=buyers,
        trip_m=trip_table(base.yard, lots, buyers),
        yard=base.yard,
    )


def schedule(day: Scenario) -> Plan:
    return optimise(day, seconds_per_goal=SECONDS_PER_GOAL)


def room_left(day: Scenario, plan: Plan, buyer: Buyer, block: int) -> int:
    """How much more this buyer could take in a block, without changing other trips."""
    trips = [t for t in plan.trips if t.buyer_id == buyer.id]
    room = buyer.capacity_kg - sum(t.mass_kg for t in trips)
    # Straw arriving now also counts against every later moment of the day.
    for later, most in zip(day.blocks, buyer.room_by_block or ()):
        if later >= block:
            room = min(room, most - sum(t.mass_kg for t in trips if t.block <= later))
    return room


def why_left(day: Scenario, plan: Plan, lot: Lot) -> str:
    """Plain reason a load has no trip in this plan."""
    taken = {(trip.truck_id, trip.block) for trip in plan.trips}
    free = {
        block
        for truck in day.trucks
        for block in day.blocks
        if lot.is_open(block) and block in truck.blocks and lot.mass_kg <= truck.capacity_kg
        and (truck.id, block) not in taken
    }
    if not free:
        return "no truck big enough is free in its pickup window"
    space = max(room_left(day, plan, buyer, block) for buyer in day.buyers if buyer.channel == lot.channel for block in free)
    if lot.mass_kg > space:
        return "no buyer has room left for it"
    return "other loads made better use of the trucks and buyers"

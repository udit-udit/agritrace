"""Schedule confirmed field pickups with the same optimiser and checker as the planning days.

The trucks, buyers and yard are the invented ones of the Sangrur day. Buyers have
no minimum order here, because a few farmers' requests are not a day's supply.
"""

from dataclasses import replace

from .geo import trip_table
from .models import Buyer, Lot, Place, Plan, Scenario
from .offers import BANK
from .planner import optimise
from .scenarios import sangrur_day

SECONDS_PER_GOAL = 3
# Invented, like the two plants. How full it gets over many days is not modelled yet.
STRAW_BANK = Buyer("BANK", "Straw bank (simulated)", 12_000, Place(30.270, 75.830), channel=BANK)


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


def why_left(day: Scenario, plan: Plan, lot: Lot) -> str:
    """Plain reason a load has no trip in this plan."""
    taken = {(trip.truck_id, trip.block) for trip in plan.trips}
    free_truck = any(
        lot.mass_kg <= truck.capacity_kg and block in truck.blocks and (truck.id, block) not in taken
        for truck in day.trucks
        for block in day.blocks
        if lot.is_open(block)
    )
    if not free_truck:
        return "no truck big enough is free in its pickup window"
    space = max(
        buyer.capacity_kg - sum(t.mass_kg for t in plan.trips if t.buyer_id == buyer.id) for buyer in day.buyers
        if buyer.channel == lot.channel
    )
    if lot.mass_kg > space:
        return "no buyer has room left for it"
    return "other loads made better use of the trucks and buyers"

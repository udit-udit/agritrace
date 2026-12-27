"""Independent check of a finished schedule.

This file does not import the optimiser or the repair engine. It looks everything
up in the original day again, so a mistake in either cannot hide itself here.
"""

from collections import Counter
from dataclasses import replace

from .models import Plan, Scenario, Truck


def find_problems(day: Scenario, plan: Plan) -> list[str]:
    """Return every broken limit in plain words. An empty list means a valid plan."""
    lots = {lot.id: lot for lot in day.lots}
    trucks = {truck.id: truck for truck in day.trucks}
    buyers = {buyer.id: buyer for buyer in day.buyers}
    problems = []
    delivered_kg = Counter()

    for trip in plan.trips:
        name = f"Block {trip.block}, truck {trip.truck_id}, lot {trip.lot_id}"
        lot, truck, buyer = lots.get(trip.lot_id), trucks.get(trip.truck_id), buyers.get(trip.buyer_id)
        if lot is None or truck is None or buyer is None:
            problems.append(f"{name}: unknown lot, truck or buyer")
            continue
        delivered_kg[buyer.id] += lot.mass_kg

        if lot.channel != buyer.channel:
            problems.append(f"{name}: the farmer chose {lot.channel}, but {buyer.id} takes {buyer.channel}")
        # Written out again on purpose, not shared with the planner.
        limit = buyer.max_moisture_pct
        if limit is not None and (lot.moisture_pct is None or lot.moisture_pct > limit):
            problems.append(f"{name}: {lot.moisture_pct}% moisture, but {buyer.id} takes up to {limit}%")
        if trip.block not in day.blocks:
            problems.append(f"{name}: block is not part of this day")
        if not lot.first_block <= trip.block <= lot.last_block:
            problems.append(f"{name}: outside pickup window {lot.first_block}-{lot.last_block}")
        if trip.block not in truck.blocks:
            problems.append(f"{name}: truck is not available")
        if lot.mass_kg > truck.capacity_kg:
            problems.append(f"{name}: {lot.mass_kg} kg does not fit {truck.capacity_kg} kg truck")
        if trip.mass_kg != lot.mass_kg:
            problems.append(f"{name}: recorded mass {trip.mass_kg} kg, should be {lot.mass_kg} kg")
        if trip.distance_m != day.trip_m[(lot.id, buyer.id)]:
            problems.append(f"{name}: recorded distance does not match the day")

    for lot_id, times in Counter(t.lot_id for t in plan.trips).items():
        if times > 1:
            problems.append(f"Lot {lot_id} is collected {times} times")
    for (truck_id, block), times in Counter((t.truck_id, t.block) for t in plan.trips).items():
        if times > 1:
            problems.append(f"Truck {truck_id} has {times} trips in block {block}")
    for buyer_id, load in delivered_kg.items():
        if load > buyers[buyer_id].capacity_kg:
            problems.append(f"Buyer {buyer_id} gets {load} kg, limit is {buyers[buyer_id].capacity_kg} kg")

    for buyer in buyers.values():
        for block, room in zip(day.blocks, buyer.room_by_block or ()):
            arrived = sum(t.mass_kg for t in plan.trips if t.buyer_id == buyer.id and t.block <= block)
            if arrived > room:
                problems.append(f"Buyer {buyer.id} is over full in block {block}: {arrived} kg has arrived, room for {room} kg")
    if plan.requested_kg != day.requested_kg:
        problems.append("Requested total does not match the day")
    return problems


def find_lock_problems(plan: Plan, locks: tuple[tuple[str, str, int], ...]) -> list[str]:
    """Every locked (lot, truck, block) must be in the plan."""
    made = {(trip.lot_id, trip.truck_id, trip.block) for trip in plan.trips}
    return [
        f"Lot {lot}: locked to truck {truck} in block {block}, but the plan does not do that"
        for lot, truck, block in locks
        if (lot, truck, block) not in made
    ]


def find_repair_problems(
    day: Scenario,
    plan: Plan,
    repaired: Plan,
    truck_id: str,
    block: int,
    spare: Truck | None = None,
    keep_farms: bool = False,
) -> list[str]:
    """Check a repaired plan against the original day and the original plan.

    The breakdown is applied again here instead of trusting the repair engine.
    """
    trucks = {truck.id: truck for truck in day.trucks}
    problems = []
    if truck_id not in trucks:
        return [f"Unknown truck {truck_id}"]
    for trip in repaired.trips:
        name = f"Block {trip.block}, truck {trip.truck_id}, lot {trip.lot_id}"
        if trip.truck_id == truck_id and trip.block >= block:
            problems.append(f"{name}: truck has broken down")
        if spare and trip.truck_id == spare.id and trip.block < block:
            problems.append(f"{name}: spare truck used before the breakdown")

    past = {trip for trip in plan.trips if trip.block < block}
    claimed_past = {trip for trip in repaired.trips if trip.block < block}
    for trip in sorted(past ^ claimed_past, key=lambda t: (t.block, t.truck_id, t.lot_id)):
        change = "removed from" if trip in past else "added to"
        problems.append(f"Lot {trip.lot_id}, truck {trip.truck_id}: {change} block {trip.block}, already finished")

    if keep_farms:
        collected = {trip.lot_id for trip in repaired.trips}
        for trip in plan.trips:
            if trip.truck_id != truck_id and trip.lot_id not in collected:
                problems.append(f"Lot {trip.lot_id}: dropped although truck {trip.truck_id} still works")

    with_spare = replace(day, trucks=day.trucks + ((spare,) if spare else ()))
    return problems + find_problems(with_spare, repaired)

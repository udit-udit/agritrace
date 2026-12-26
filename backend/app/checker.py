"""Independent check of a finished schedule.

This file does not import the optimiser. It looks everything up in the original
day again, so a mistake in the optimiser cannot hide itself here.
"""

from collections import Counter

from .models import Plan, Scenario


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

    if plan.requested_kg != day.requested_kg:
        problems.append("Requested total does not match the day")
    return problems

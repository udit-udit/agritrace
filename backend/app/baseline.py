"""Manual dispatch rule used for comparison: always take the nearest job.

In each time block, trucks choose in their listed order. A truck takes the
shortest trip it can legally make now. It never looks ahead, which is how it can
miss a farm whose only pickup window is closing.
"""

from .models import Plan, Scenario, Trip


def nearest_first(day: Scenario) -> Plan:
    waiting = {lot.id: lot for lot in day.lots}
    space_kg = {buyer.id: buyer.capacity_kg for buyer in day.buyers}
    trips = []

    for block in day.blocks:
        for truck in day.trucks:
            if block not in truck.blocks:
                continue
            options = [
                (day.trip_m[(lot.id, buyer.id)], lot.id, buyer.id)
                for lot in waiting.values()
                if lot.is_open(block) and lot.mass_kg <= truck.capacity_kg
                for buyer in day.buyers
                if lot.mass_kg <= space_kg[buyer.id]
            ]
            if not options:
                continue
            # Ids break ties, so the same day always gives the same plan.
            distance_m, lot_id, buyer_id = min(options)
            lot = waiting.pop(lot_id)
            space_kg[buyer_id] -= lot.mass_kg
            trips.append(Trip(truck.id, lot_id, buyer_id, block, lot.mass_kg, distance_m))

    return Plan("Nearest first", day.requested_kg, tuple(trips))

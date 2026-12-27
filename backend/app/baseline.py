"""Simple dispatch rules used for comparison.

In each time block, trucks choose in their listed order and take the best trip
they can legally make now. The rules differ only in what "best" means. Neither
plans the whole day, so one truck's choice can block a better one later.
"""

from collections.abc import Callable

from .models import Lot, Plan, Scenario, Trip


def nearest_first(day: Scenario) -> Plan:
    """The manual schedule: always take the shortest trip."""
    return dispatch(day, "Nearest first", lambda lot, distance_m: (distance_m,))


def deadline_first(day: Scenario) -> Plan:
    """A smarter rule: the window that closes soonest, then the bigger lot, then distance."""
    return dispatch(
        day, "Deadline first", lambda lot, distance_m: (lot.last_block, -lot.mass_kg, distance_m)
    )


def dispatch(day: Scenario, method: str, rank: Callable[[Lot, int], tuple]) -> Plan:
    waiting = {lot.id: lot for lot in day.lots}
    space_kg = {buyer.id: buyer.capacity_kg for buyer in day.buyers}
    trips = []

    for block in day.blocks:
        for truck in day.trucks:
            if block not in truck.blocks:
                continue
            options = [
                (rank(lot, day.trip_m[(lot.id, buyer.id)]), lot.id, buyer.id)
                for lot in waiting.values()
                if lot.is_open(block) and lot.mass_kg <= truck.capacity_kg
                for buyer in day.buyers
                if lot.mass_kg <= space_kg[buyer.id] and buyer.accepts(lot)
            ]
            if not options:
                continue
            # Ids break ties, so the same day always gives the same plan.
            _, lot_id, buyer_id = min(options)
            distance_m = day.trip_m[(lot_id, buyer_id)]
            lot = waiting.pop(lot_id)
            space_kg[buyer_id] -= lot.mass_kg
            trips.append(Trip(truck.id, lot_id, buyer_id, block, lot.mass_kg, distance_m))

    return Plan(method, day.requested_kg, tuple(trips))

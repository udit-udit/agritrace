"""Rain is coming: which bales to get under cover today, heaviest first.

Bales left in the open can soak, rot and be refused by a buyer. So when rain is forecast,
the day is planned again with a covered store as an extra place to deliver, and then once
more with one hired truck. The optimiser already collects as many tonnes as it can, which
favours heavy loads. The store is a last resort: straw that a plant can take is still sold.
What still stays outside is listed, heaviest first, to be covered.
"""

from dataclasses import replace

from .bank import room_by_block
from .geo import trip_table
from .models import Buyer, Lot, Place, Plan, Scenario, Truck
from .planner import optimise

STORE = Buyer("STORE", "Covered store (simulated)", room_by_block()[-1], Place(30.270, 75.830), room_by_block=room_by_block())
HIRED = ("HIRED", 6000)
SECONDS_PER_GOAL = 3


def with_store(day: Scenario, hired: bool) -> Scenario:
    """The same day with a covered store and, if asked, one more truck."""
    store = STORE
    # On a shorter day the store has only had that many blocks to empty.
    room = STORE.room_by_block[: len(day.blocks)]
    store = replace(store, room_by_block=room, capacity_kg=room[-1])
    trucks = day.trucks + ((Truck(HIRED[0], HIRED[1], frozenset(day.blocks)),) if hired else ())
    return replace(
        day,
        trucks=trucks,
        buyers=day.buyers + (store,),
        trip_m={**day.trip_m, **trip_table(day.yard, day.lots, (store,))},
    )


def outside(day: Scenario, plan: Plan) -> list[Lot]:
    """Loads still in the field after the plan, heaviest first."""
    taken = {trip.lot_id for trip in plan.trips}
    return sorted((lot for lot in day.lots if lot.id not in taken), key=lambda lot: (-lot.mass_kg, lot.id))


def shelter_plans(day: Scenario, today: Plan) -> list[tuple[str, Scenario, Plan]]:
    """Today's plan, then with the store, then with the store and a hired truck."""
    rows = [("As planned", day, today)]
    for name, hired in (("Use the covered store", False), ("Store and one hired truck", True)):
        changed = with_store(day, hired)
        rows.append((name, changed, optimise(changed, SECONDS_PER_GOAL, start=rows[-1][2].trips, last_resort=STORE.id)))
    return rows


BALE_KG = 300  # an assumed round bale, only to turn tonnes into a number people can picture


def hit_by_rain(day: Scenario, plan: Plan, wet_parts: list[int]) -> dict:
    """What rain in these parts of a day (see weather.py) could spoil if the day's plan is followed.

    Bales get wet if they still lie in the field when the first rain comes, so loads collected
    before it are safe. Trucks are held up only during the wet blocks themselves.
    """
    trip_of = {trip.lot_id: trip for trip in plan.trips}
    first = min(wet_parts, default=None)
    lying = [] if first is None else [lot for lot in day.lots if lot.id not in trip_of or trip_of[lot.id].block >= first]
    stopped = [trip for trip in plan.trips if trip.block in wet_parts]
    kg = sum(lot.mass_kg for lot in lying)
    return {
        "outside_t": kg / 1000,
        "bales": round(kg / BALE_KG),
        "loads": [
            {"lot": lot.id, "village": lot.village, "tonnes": lot.mass_kg / 1000, "block": trip_of[lot.id].block if lot.id in trip_of else None}
            for lot in sorted(lying, key=lambda lot: (-lot.mass_kg, lot.id))
        ],
        "trips": [{"lot": trip.lot_id, "truck": trip.truck_id, "block": trip.block, "tonnes": trip.mass_kg / 1000} for trip in stopped],
        "trips_t": sum(trip.mass_kg for trip in stopped) / 1000,
        "trucks": sorted({trip.truck_id for trip in stopped}),
    }

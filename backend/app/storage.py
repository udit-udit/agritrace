"""A farmer's order to keep straw dry: a place in the covered store, or a cover on the field.

Mock only: nothing is booked or paid, and nothing is kept on the server. Every price is invented.

    covered store   carrying 550 a tonne, then 40 a tonne for each day
    cover sheets    150 a tonne, the straw stays on the field

The store has room for 30 t of farmers' straw. Orders are taken in the order they were made, and
one that would not fit on every one of its days is refused with the first full day named.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta
from math import ceil

from .bank import room_by_block
from .offers import DIRECT, OFFERS

STORE, COVER = "store", "cover"
ROOM_KG = room_by_block()[-1]
TRUCK_KG = 6000
MOVE_INR_PER_T = OFFERS[DIRECT].transport
KEEP_INR_PER_T_DAY = 40
COVER_INR_PER_T = 150


@dataclass(frozen=True)
class Order:
    kind: str
    kg: int
    start: date
    days: int

    @property
    def dates(self) -> list[date]:
        return [self.start + timedelta(days=n) for n in range(self.days)]


def price(order: Order) -> dict:
    tonnes = order.kg / 1000
    if order.kind == COVER:
        return {"move_inr": 0, "keep_inr": round(tonnes * COVER_INR_PER_T), "trucks": 0}
    return {
        "move_inr": round(tonnes * MOVE_INR_PER_T),
        "keep_inr": round(tonnes * KEEP_INR_PER_T_DAY * order.days),
        "trucks": ceil(order.kg / TRUCK_KG),
    }


def answer(orders: list[Order]) -> dict:
    """The price of each order, whether it fits, and the room left in the store on each day."""
    used: Counter = Counter()
    rows = []
    for order in orders:
        problem = None
        if order.kind == STORE:
            full = next((day for day in order.dates if used[day] + order.kg > ROOM_KG), None)
            if full:
                problem = f"the store has only {(ROOM_KG - used[full]) / 1000:g} t of room left on {full:%d %b}"
            else:
                used.update({day: order.kg for day in order.dates})
        cost = price(order)
        rows.append({**cost, "total_inr": cost["move_inr"] + cost["keep_inr"], "problem": problem})
    return {
        "orders": rows,
        "room_t": ROOM_KG / 1000,
        "used_t": {day.isoformat(): kg / 1000 for day, kg in sorted(used.items())},
    }

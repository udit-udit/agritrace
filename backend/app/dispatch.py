"""What a dispatcher may change: put some loads first, or pin a load to a truck and block.

Neither can break a hard limit. A lock that no legal plan can honour is refused with the
reason, before any planning. Priority loads are collected first even if that means less
straw in total, so the page shows what the choice costs.
"""

from dataclasses import dataclass

from .models import Scenario
from .planner import CannotPlan, optimise

# A dispatcher is waiting. Proving a priority plan best can take much longer than finding it.
SECONDS_PER_GOAL = 3


class Refused(ValueError):
    """A lock that no plan can honour, with the reason in plain words."""


@dataclass(frozen=True)
class Lock:
    lot_id: str
    truck_id: str
    block: int
    reason: str


def check_locks(day: Scenario, priority: frozenset[str], locks: tuple[Lock, ...]) -> None:
    lots = {lot.id: lot for lot in day.lots}
    trucks = {truck.id: truck for truck in day.trucks}
    unknown = sorted(priority - set(lots))
    if unknown:
        raise Refused(f"No lot called {unknown[0]}")
    seen, taken = set(), {}
    for lock in locks:
        lot, truck = lots.get(lock.lot_id), trucks.get(lock.truck_id)
        if lot is None:
            raise Refused(f"No lot called {lock.lot_id}")
        if truck is None:
            raise Refused(f"No truck called {lock.truck_id}")
        if not lock.reason.strip():
            raise Refused(f"{lot.id}: write down why it is locked")
        if lot.id in seen:
            raise Refused(f"{lot.id} is locked twice")
        seen.add(lot.id)
        if not lot.is_open(lock.block):
            raise Refused(f"{lot.id} can only be collected in blocks {lot.first_block} to {lot.last_block}")
        if lock.block not in truck.blocks:
            raise Refused(f"{truck.id} is not working in block {lock.block}")
        if lot.mass_kg > truck.capacity_kg:
            raise Refused(f"{lot.id} weighs {lot.mass_kg / 1000:g} t and {truck.id} carries {truck.capacity_kg / 1000:g} t")
        other = taken.setdefault((truck.id, lock.block), lot.id)
        if other != lot.id:
            raise Refused(f"{truck.id} cannot take both {other} and {lot.id} in block {lock.block}")


def plan_with(day: Scenario, priority: frozenset[str], locks: tuple[Lock, ...]):
    check_locks(day, priority, locks)
    try:
        return optimise(day, seconds_per_goal=SECONDS_PER_GOAL, priority=priority, locks=tuple((l.lot_id, l.truck_id, l.block) for l in locks))
    except CannotPlan:
        raise Refused("The locked loads cannot all be delivered: the buyers do not have room for them, or they are too wet")

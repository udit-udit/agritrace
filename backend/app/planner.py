"""Optimised schedule: choose a truck, block and buyer for every lot together.

Four goals are solved in order, and a later goal can never undo an earlier one:
1. leave as little straw uncollected as possible,
2. then fall short of buyers' minimum orders by as little as possible,
3. then drive the shortest total distance,
4. then finish early, to leave spare time if something goes wrong.

Many plans can tie on all of these (43,584 on the Sangrur day), so a last fixed
tie-break makes every computer choose the same one.

When a plan is being repaired, keeping promised trips comes between goals 2 and 3.
"""

from random import Random

from ortools.sat.python import cp_model

from .models import Plan, Scenario, Trip


class CannotPlan(Exception):
    """No plan honours the locked trips."""


def possible_trips(day: Scenario) -> list[Trip]:
    """Every trip that is legal by itself: window open, truck free, load fits."""
    return [
        Trip(truck.id, lot.id, buyer.id, block, lot.mass_kg, day.trip_m[(lot.id, buyer.id)])
        for lot in day.lots
        for truck in day.trucks
        if lot.mass_kg <= truck.capacity_kg
        for block in day.blocks
        if lot.is_open(block) and block in truck.blocks
        for buyer in day.buyers
        if buyer.channel == lot.channel
    ]


def most_collectable_kg(day: Scenario) -> int:
    """Largest total of whole lots that all buyers together could accept.

    Trucks and windows are ignored, so no real plan can exceed this. Telling the
    solver saves it from slowly proving the same fact.
    """
    space_kg = sum(buyer.capacity_kg for buyer in day.buyers)
    totals = {0}
    for lot in day.lots:
        totals |= {kg + lot.mass_kg for kg in totals if kg + lot.mass_kg <= space_kg}
    return max(totals)


def optimise(
    day: Scenario,
    seconds_per_goal: float = 10,
    seed: int = 7,
    promised: tuple[Trip, ...] = (),
    keep_farms: bool = False,
    start: tuple[Trip, ...] = (),
    fair: bool = False,
    priority: frozenset[str] = frozenset(),
    locks: tuple[tuple[str, str, int], ...] = (),
    last_resort: str | None = None,
) -> Plan:
    """Find the best plan. Promised trips must be possible together, as in a repair.

    With keep_farms, every farm with a promised trip must still be collected, though
    its truck, time or buyer may change.
    A start is any legal plan to improve on. It is kept if time runs out.
    With fair, the worst served village comes before distance.
    Priority lots are collected before anything else is counted. A lock is (lot, truck,
    block) and must happen; the buyer is still chosen here. A last resort buyer, such as a
    store, gets only what cannot go elsewhere, even if it is nearer.
    """
    trips = possible_trips(day)
    model = cp_model.CpModel()
    # use[n] is 1 when trip n is part of the plan.
    use = [model.new_bool_var(f"{t.lot_id}_{t.truck_id}_{t.block}_{t.buyer_id}") for t in trips]

    must_collect = {trip.lot_id for trip in promised} if keep_farms else set()

    def chosen(test):
        return [var for var, trip in zip(use, trips) if test(trip)]

    for lot in day.lots:
        options = chosen(lambda t: t.lot_id == lot.id)
        if lot.id in must_collect:
            model.add_exactly_one(options)
        else:
            model.add_at_most_one(options)
    for truck in day.trucks:
        for block in day.blocks:
            model.add_at_most_one(chosen(lambda t: (t.truck_id, t.block) == (truck.id, block)))
    for lot_id, truck_id, block in locks:
        model.add_exactly_one(chosen(lambda t: (t.lot_id, t.truck_id, t.block) == (lot_id, truck_id, block)))
    shortfalls = []
    for buyer in day.buyers:
        load = sum(v * t.mass_kg for v, t in zip(use, trips) if t.buyer_id == buyer.id)
        model.add(load <= buyer.capacity_kg)
        if buyer.room_by_block:
            for block, room in zip(day.blocks, buyer.room_by_block):
                model.add(sum(v * t.mass_kg for v, t in zip(use, trips) if t.buyer_id == buyer.id and t.block <= block) <= room)
        if buyer.minimum_kg:
            # How far below its minimum order this buyer ends up, never negative.
            short = model.new_int_var(0, buyer.minimum_kg, f"short_{buyer.id}")
            model.add(short >= buyer.minimum_kg - load)
            shortfalls.append(short)

    collected = sum(v * t.mass_kg for v, t in zip(use, trips))
    model.add(collected <= most_collectable_kg(day))
    distance = sum(v * t.distance_m for v, t in zip(use, trips))
    lateness = sum(v * t.block for v, t in zip(use, trips))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = seconds_per_goal
    solver.parameters.num_workers = 1  # one worker and a fixed seed keep runs repeatable
    solver.parameters.random_seed = seed

    # The start, or the promised trips alone, is a legal plan, so there is always a fallback.
    picked = [int(trip in (start or promised)) for trip in trips]
    proven = True
    goals = []
    if priority:
        wanted = sum(lot.mass_kg for lot in day.lots if lot.id in priority)
        goals.append(wanted - sum(v * t.mass_kg for v, t in zip(use, trips) if t.lot_id in priority))
    goals.append(day.requested_kg - collected)
    if shortfalls:
        goals.append(sum(shortfalls))
    if promised:
        # Each promised trip that disappears or changes counts as one broken promise.
        goals.append(len(promised) - sum(chosen(lambda t: t in promised)))
    if fair:
        # worst is the smallest share, in thousandths, that any village gets.
        worst = model.new_int_var(0, 1000, "worst_village_share")
        for village in dict.fromkeys(lot.village for lot in day.lots):
            lots = {lot.id: lot.mass_kg for lot in day.lots if lot.village == village}
            served = sum(v * t.mass_kg for v, t in zip(use, trips) if t.lot_id in lots)
            model.add(1000 * served >= worst * sum(lots.values()))
        goals.append(1000 - worst)
    if last_resort:
        goals.append(sum(v * t.mass_kg for v, t in zip(use, trips) if t.buyer_id == last_resort))
    goals += [distance, lateness]
    # Give every trip a fixed random number and prefer the lowest total. It has no
    # meaning for the farm, so it comes last and does not affect "proven best".
    numbers = Random(0)
    tie_break = sum(v * numbers.randrange(1_000_000) for v in use)
    for goal in [*goals, tie_break]:
        model.minimize(goal)
        # Start from the plan found so far, which already meets the earlier goals.
        model.clear_hints()
        for var, value in zip(use, picked):
            model.add_hint(var, value)
        status = solver.solve(model)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            # Without any solution yet, the empty fallback would ignore the locks.
            if locks and (status == cp_model.INFEASIBLE or goal is goals[0]):
                raise CannotPlan()
            if status != cp_model.UNKNOWN:
                raise RuntimeError(f"Solver failed: {solver.status_name(status)}")
            proven = proven and goal is tie_break  # out of time: keep the previous plan
            break
        picked = [solver.value(var) for var in use]
        if goal is not tie_break:
            proven = proven and status == cp_model.OPTIMAL
        # Lock in this goal before moving to the next one.
        model.add(goal <= solver.value(goal))

    plan = tuple(trip for trip, value in zip(trips, picked) if value)
    return Plan("Optimised", day.requested_kg, plan, proven_best=proven)

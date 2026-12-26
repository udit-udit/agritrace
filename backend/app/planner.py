"""Optimised schedule: choose a truck, block and buyer for every lot together.

Four goals are solved in order, and a later goal can never undo an earlier one:
1. leave as little straw uncollected as possible,
2. then fall short of buyers' minimum orders by as little as possible,
3. then drive the shortest total distance,
4. then finish early, to leave spare time if something goes wrong.

When a plan is being repaired, keeping promised trips comes between goals 2 and 3.
"""

from ortools.sat.python import cp_model

from .models import Plan, Scenario, Trip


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
    day: Scenario, seconds_per_goal: float = 10, seed: int = 7, promised: tuple[Trip, ...] = ()
) -> Plan:
    trips = possible_trips(day)
    model = cp_model.CpModel()
    # use[n] is 1 when trip n is part of the plan.
    use = [model.new_bool_var(f"{t.lot_id}_{t.truck_id}_{t.block}_{t.buyer_id}") for t in trips]

    def chosen(test):
        return [var for var, trip in zip(use, trips) if test(trip)]

    for lot in day.lots:
        model.add_at_most_one(chosen(lambda t: t.lot_id == lot.id))
    for truck in day.trucks:
        for block in day.blocks:
            model.add_at_most_one(chosen(lambda t: (t.truck_id, t.block) == (truck.id, block)))
    shortfalls = []
    for buyer in day.buyers:
        load = sum(v * t.mass_kg for v, t in zip(use, trips) if t.buyer_id == buyer.id)
        model.add(load <= buyer.capacity_kg)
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

    picked = [0] * len(trips)
    proven = True
    goals = [day.requested_kg - collected]
    if shortfalls:
        goals.append(sum(shortfalls))
    if promised:
        # Each promised trip that disappears or changes counts as one broken promise.
        goals.append(len(promised) - sum(chosen(lambda t: t in promised)))
    goals += [distance, lateness]
    for goal in goals:
        model.minimize(goal)
        # Start from the plan found so far, which already meets the earlier goals.
        model.clear_hints()
        for var, value in zip(use, picked):
            model.add_hint(var, value)
        status = solver.solve(model)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            if status != cp_model.UNKNOWN:
                raise RuntimeError(f"Solver failed: {solver.status_name(status)}")
            proven = False  # out of time: keep the plan from the previous goal
            break
        picked = [solver.value(var) for var in use]
        proven = proven and status == cp_model.OPTIMAL
        # Lock in this goal before moving to the next one.
        model.add(goal <= solver.value(goal))

    plan = tuple(trip for trip, value in zip(trips, picked) if value)
    return Plan("Optimised", day.requested_kg, plan, proven_best=proven)

import pytest

from app.models import Plan, Trip
from app.planner import optimise
from app.scenarios import sangrur_day

# One of the many equally good Sangrur plans, written out so that the breakdown
# examples worked by hand do not depend on which tied plan the optimiser picks.
MORNING = """
1 T1 S09 BOARD | 1 T2 S03 BIO | 1 T3 S11 BIO
2 T1 S07 BIO | 2 T2 S01 BOARD | 2 T3 S04 BOARD
3 T1 S08 BIO | 3 T2 S06 BIO | 3 T3 S05 BIO
4 T1 S10 BOARD | 4 T2 S02 BOARD
"""


@pytest.fixture(scope="session")
def sangrur():
    """The Sangrur day and a fixed optimal plan for it."""
    day = sangrur_day()
    mass = {lot.id: lot.mass_kg for lot in day.lots}
    trips = []
    for entry in MORNING.replace("\n", "|").split("|"):
        if entry.strip():
            block, truck, lot, buyer = entry.split()
            trips.append(Trip(truck, lot, buyer, int(block), mass[lot], day.trip_m[(lot, buyer)]))
    plan = Plan("Morning", day.requested_kg, tuple(trips), proven_best=True)
    best = optimise(day)
    assert (plan.missed_kg, plan.distance_m) == (best.missed_kg, best.distance_m)
    return day, plan

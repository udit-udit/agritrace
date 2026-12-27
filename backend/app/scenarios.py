"""Simulated planning days. No real farm, buyer or booking is represented."""

from dataclasses import replace

from .geo import trip_table
from .models import Buyer, Lot, Place, Scenario, Truck


def five_farms() -> Scenario:
    """Small case that can be checked by hand: one buyer, two trucks, three blocks."""
    rows = [("A", 4, 1, 3, 8), ("B", 6, 1, 1, 14), ("C", 4, 1, 2, 10), ("D", 6, 2, 3, 16), ("E", 4, 2, 2, 12)]
    blocks = (1, 2, 3)
    return Scenario(
        name="Five farms",
        blocks=blocks,
        lots=tuple(Lot(i, f"Farm {i}", t * 1000, first, last) for i, t, first, last, _ in rows),
        trucks=(Truck("L", 6000, frozenset(blocks)), Truck("S", 4000, frozenset(blocks))),
        buyers=(Buyer("DEPOT", "Buyer depot", 24_000),),
        trip_m={(i, "DEPOT"): km * 1000 for i, _, _, _, km in rows},
    )


def sangrur_day() -> Scenario:
    """Two buyers and three trucks around Sangrur, Punjab.

    Coordinates are approximate town locations. Quantities, windows, trucks and
    buyers are invented for the demo.
    """
    blocks = (1, 2, 3, 4)
    lots = (
        Lot("S01", "Sunam", 5200, 1, 2, Place(30.128, 75.799)),
        Lot("S02", "Sunam", 3600, 2, 4, Place(30.141, 75.812)),
        Lot("S03", "Longowal", 5800, 1, 1, Place(30.214, 75.685)),
        Lot("S04", "Longowal", 2900, 1, 3, Place(30.205, 75.700)),
        Lot("S05", "Dhuri", 4000, 2, 3, Place(30.369, 75.868)),
        Lot("S06", "Dhuri", 5500, 3, 4, Place(30.355, 75.880)),
        Lot("S07", "Bhawanigarh", 3800, 1, 2, Place(30.267, 76.037)),
        Lot("S08", "Bhawanigarh", 5900, 2, 3, Place(30.255, 76.020)),
        Lot("S09", "Dirba", 2800, 1, 4, Place(30.070, 75.990)),
        Lot("S10", "Dirba", 4800, 3, 4, Place(30.082, 75.975)),
        Lot("S11", "Sangrur", 3000, 1, 4, Place(30.245, 75.842)),
        Lot("S12", "Sangrur", 2500, 1, 2, Place(30.236, 75.855)),
    )
    buyers = (
        Buyer("BIO", "Biogas plant (simulated)", 28_000, Place(30.290, 75.900), minimum_kg=20_000),
        Buyer("BOARD", "Board mill (simulated)", 20_000, Place(30.150, 75.880), minimum_kg=15_000),
    )
    yard = Place(30.250, 75.850)
    return Scenario(
        name="Sangrur day",
        blocks=blocks,
        lots=lots,
        trucks=(
            Truck("T1", 6000, frozenset(blocks)),
            Truck("T2", 6000, frozenset(blocks)),
            Truck("T3", 4000, frozenset(blocks)),
        ),
        buyers=buyers,
        trip_m=trip_table(yard, lots, buyers),
        yard=yard,
    )


def short_of_trucks() -> Scenario:
    """The Sangrur villages with two trucks, where the fairest plan and the shortest differ.

    Chosen from 60 randomly varied days to show the effect: on 3 of them a fairer plan
    existed that left no more straw behind.
    """
    rows = [(2500, 2, 2), (3900, 3, 4), (5300, 2, 3), (3200, 1, 3), (2000, 2, 2), (4900, 3, 3),
            (2500, 1, 4), (2100, 2, 4), (4700, 3, 4), (3300, 1, 1), (4300, 3, 3), (3300, 3, 4)]
    base = sangrur_day()
    lots = tuple(
        replace(lot, mass_kg=kg, first_block=first, last_block=last) for lot, (kg, first, last) in zip(base.lots, rows)
    )
    return replace(base, name="Two trucks only", lots=lots, trucks=base.trucks[:2])


def moisture_day() -> Scenario:
    """The Sangrur farms, with straw of measured moisture and four plants that differ in what they take.

    Moisture and limits are invented, and were fixed before any plan was run.
    """
    base = sangrur_day()
    moisture = (11, 14, 18, 24, 10, 13, 28, 16, 12, 22, 19, 15)
    lots = tuple(replace(lot, moisture_pct=pct) for lot, pct in zip(base.lots, moisture))
    buyers = (
        Buyer("PELLET", "Pellet plant (simulated)", 12_000, Place(30.200, 75.760), 6_000, max_moisture_pct=12),
        Buyer("BOARD", "Board mill (simulated)", 14_000, Place(30.150, 75.880), 8_000, max_moisture_pct=15),
        Buyer("POWER", "Power plant (simulated)", 16_000, Place(30.330, 75.930), 8_000, max_moisture_pct=20),
        Buyer("BIO", "Biogas plant (simulated)", 14_000, Place(30.290, 75.900), 6_000, max_moisture_pct=35),
    )
    return replace(
        base, name="Four plants, moisture limits", lots=lots, buyers=buyers, trip_m=trip_table(base.yard, lots, buyers)
    )


SCENARIOS = {
    "five-farms": five_farms,
    "sangrur": sangrur_day,
    "two-trucks": short_of_trucks,
    "moisture": moisture_day,
}

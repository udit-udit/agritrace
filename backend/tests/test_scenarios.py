from dataclasses import replace

import pytest

from app.geo import ROAD_FACTOR, road_m, straight_line_m
from app.models import Lot, Place
from app.scenarios import SCENARIOS, five_farms, sangrur_day


def test_one_degree_of_latitude_is_about_111_km():
    assert straight_line_m(Place(30, 75), Place(31, 75)) == pytest.approx(111_195, abs=50)


def test_road_distance_is_symmetric_and_longer_than_straight_line():
    a, b = Place(30.128, 75.799), Place(30.369, 75.868)
    assert road_m(a, b) == road_m(b, a)
    assert road_m(a, b) == pytest.approx(straight_line_m(a, b) * ROAD_FACTOR, abs=1)


def test_five_farms_requests_24_tonnes():
    assert five_farms().requested_kg == 24_000


@pytest.mark.parametrize("build", SCENARIOS.values())
def test_every_lot_fits_a_truck_and_a_pickup_block(build):
    day = build()
    for lot in day.lots:
        assert any(lot.mass_kg <= truck.capacity_kg for truck in day.trucks)
        assert any(lot.is_open(block) for block in day.blocks)


def test_sangrur_buyers_differ_in_distance_for_the_same_lot():
    day = sangrur_day()
    assert day.trip_m[("S05", "BIO")] < day.trip_m[("S05", "BOARD")]
    assert day.trip_m[("S09", "BOARD")] < day.trip_m[("S09", "BIO")]


def test_bad_records_are_rejected():
    with pytest.raises(ValueError, match="window"):
        Lot("X", "Village", 1000, 3, 2)
    with pytest.raises(ValueError, match="mass"):
        Lot("X", "Village", 0, 1, 2)
    day = five_farms()
    with pytest.raises(ValueError, match="Duplicate lot"):
        replace(day, lots=day.lots + (day.lots[0],))
    with pytest.raises(ValueError, match="No trip distance"):
        replace(day, trip_m={})

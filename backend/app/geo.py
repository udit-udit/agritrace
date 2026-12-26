"""Approximate road distances from map coordinates."""

from math import asin, cos, radians, sin, sqrt

from .models import Buyer, Lot, Place

EARTH_RADIUS_M = 6_371_000
# Roads are longer than straight lines. This is an assumption, not a measurement.
ROAD_FACTOR = 1.3


def straight_line_m(a: Place, b: Place) -> float:
    """Great-circle distance using the haversine formula."""
    lat_a, lat_b = radians(a.lat), radians(b.lat)
    d_lat, d_lon = lat_b - lat_a, radians(b.lon - a.lon)
    h = sin(d_lat / 2) ** 2 + cos(lat_a) * cos(lat_b) * sin(d_lon / 2) ** 2
    return 2 * EARTH_RADIUS_M * asin(sqrt(h))


def road_m(a: Place, b: Place) -> int:
    return round(straight_line_m(a, b) * ROAD_FACTOR)


def trip_table(yard: Place, lots: tuple[Lot, ...], buyers: tuple[Buyer, ...]) -> dict:
    """Length of yard -> farm -> buyer -> yard for every farm and buyer."""
    return {
        (lot.id, buyer.id): road_m(yard, lot.place)
        + road_m(lot.place, buyer.place)
        + road_m(buyer.place, yard)
        for lot in lots
        for buyer in buyers
    }

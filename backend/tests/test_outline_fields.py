"""Watershed outlines, on small made-up fields and on the saved result."""

import json

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("skimage", reason="needs requirements-satellite.txt")

from satellite.fetch_images import FOLDER, LAT_LON, UTM  # noqa: E402
from satellite.outline_fields import (  # noqa: E402
    MIN_HECTARES, crop_land, outline, spread_left, square_grid, usable,
)

DATES = ["2026-09-08", "2026-10-13", "2026-10-28", "2026-11-22"]


def season(*columns: tuple[int, list[int]]) -> np.ndarray:
    """A 40-pixel-high strip of fields: each is a width in pixels and its NDVI per date."""
    noise = np.random.default_rng(1).normal(0, 0.5, (len(DATES), 40, sum(w for w, _ in columns)))
    picture = np.concatenate(
        [np.broadcast_to(np.array(v)[:, None, None], (len(DATES), 40, w)) for w, v in columns], axis=2
    )
    return np.round(picture + noise).astype(np.int8)


EARLY, LATE, TREES = [88, 45, 20, 12], [78, 80, 70, 24], [70, 70, 68, 66]


def test_fields_cut_on_different_days_are_separated():
    # Six fields, 15 pixels wide, cut early and late in turn. Each date's edges are judged
    # against that date's strongest tenth, so borders must show on every date, as they do
    # in the real images (jumps of 10 to 16, against about 1 on quiet ground).
    ndvi = season(*[(15, EARLY), (15, LATE)] * 3)
    regions = outline(ndvi, crop_land(ndvi, DATES))
    middles = [regions[:, 15 * k + 3 : 15 * k + 12] for k in range(6)]
    owners = [np.bincount(m.ravel()).argmax() for m in middles]
    assert 0 not in owners
    assert len(set(owners)) == 6
    assert all((m == owner).mean() > 0.95 for m, owner in zip(middles, owners))


def test_trees_and_villages_are_not_fields():
    village = [15, 14, 15, 14]
    ndvi = season((20, EARLY), (15, TREES), (15, village))
    land = crop_land(ndvi, DATES)
    assert land[:, :20].all()
    assert not land[:, 20:].any()


def test_hazy_dates_are_left_out():
    assert usable([{"haze": 0.01}, {"haze": 0.10}, {"haze": 0.07}]) == [0, 2]


def test_spread_by_hand():
    values = np.array([[10, 10, 50, 50]])
    assert spread_left(values, np.array([[1, 1, 2, 2]])) == 0  # each region is uniform
    assert spread_left(values, np.array([[1, 1, 1, 1]])) == 1  # one region explains nothing
    assert spread_left(values, np.array([[1, 2, 1, 2]])) == 1


def test_grid_has_about_the_requested_number_of_pieces():
    grid = square_grid(np.ones((100, 100), bool), 100)
    assert len(np.unique(grid)) == 100


@pytest.fixture(scope="module")
def saved() -> dict:
    return json.loads((FOLDER / "fields.json").read_text())


def test_saved_outlines_enclose_the_stated_area(saved):
    from rasterio.warp import transform

    differences = []
    for field in saved["fields"]:
        lat, lon = zip(*field["outline"])
        x, y = map(np.array, transform(LAT_LON, UTM, lon, lat))
        hectares = abs((x * np.roll(y, -1) - y * np.roll(x, -1)).sum()) / 2 / 10_000  # shoelace formula
        differences.append(abs(hectares - field["hectares"]) / field["hectares"])
    assert np.median(differences) < 0.05
    assert np.percentile(differences, 95) < 0.25


def test_every_saved_field_has_a_full_history(saved):
    images = json.loads((FOLDER / "images.json").read_text())["images"]
    assert len({f["id"] for f in saved["fields"]}) == len(saved["fields"]) > 1000
    for field in saved["fields"]:
        assert field["hectares"] >= MIN_HECTARES
        assert len(field["ndvi"]) == len(field["ndmi"]) == len(images)


def test_outlines_beat_a_square_grid_on_hidden_dates(saved):
    assert saved["check"]["spread_left_fields"] < 0.75 * saved["check"]["spread_left_grid"]

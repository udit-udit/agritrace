"""The satellite formulas and the images saved in the repository. Nothing is downloaded."""

import json
from datetime import date

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("rasterio", reason="needs requirements-satellite.txt")

from satellite.fetch_images import (  # noqa: E402
    FOLDER, MIN_CLEAR, NO_VALUE, SIZE_PX, Candidate, best_per_period, clear_pixels, haze_level,
    index, reflectance, square_bounds,
)


def image(day: str, clear: float = 1.0, haze: float = 0.02) -> Candidate:
    return Candidate(date.fromisoformat(day), clear, haze, {"id": day})


def days(chosen: list[Candidate]) -> list[str]:
    return [str(c.day) for c in chosen]


def test_ndvi_by_hand():
    # A green field reflects 45% of near-infrared light but only 5% of red: 0.40 / 0.50 = 0.80
    seen = np.array([True])
    assert index(np.array([0.45]), np.array([0.05]), seen)[0] == 80
    # Bare soil reflects both about equally: 0.05 / 0.45 = 0.11
    assert index(np.array([0.25]), np.array([0.20]), seen)[0] == 11


def test_no_value_under_cloud_or_without_light():
    value = index(np.array([0.45, 0.0]), np.array([0.05, 0.0]), np.array([False, True]))
    assert value.tolist() == [NO_VALUE, NO_VALUE]


def test_stored_numbers_become_reflectance():
    assert reflectance(np.array([4500]), offset_applied=True)[0] == pytest.approx(0.45)
    assert reflectance(np.array([5500]), offset_applied=False)[0] == pytest.approx(0.45)
    assert reflectance(np.array([500]), offset_applied=False)[0] == 0  # never negative


def test_clear_means_the_ground_is_visible():
    # 0 missing, 3 cloud shadow, 4 plants, 5 bare soil, 9 cloud, 10 thin cloud
    assert clear_pixels(np.array([0, 3, 4, 5, 9, 10])).tolist() == [False, False, True, True, False, False]


def test_haze_raises_the_darkest_ground():
    ground = np.linspace(0.02, 0.30, 100)
    hazy = 0.10 + 0.8 * ground
    assert haze_level(hazy) > haze_level(ground) + 0.05


def test_least_hazy_image_wins_in_each_period():
    chosen = best_per_period([
        image("2026-10-23", haze=0.12), image("2026-10-28", haze=0.03), image("2026-11-02", haze=0.09),
    ])
    assert days(chosen) == ["2026-10-28", "2026-11-02"]  # periods start 20 and 30 October


def test_cloudy_images_are_never_kept():
    assert best_per_period([image("2026-10-23", clear=MIN_CLEAR - 0.01, haze=0.0)]) == []


def test_square_is_five_kilometres():
    west, south, east, north = square_bounds()
    assert (east - west, north - south) == (5000, 5000)
    assert west % 20 == south % 20 == 0  # lines up with the 20 m bands


def test_saved_images_match_their_description():
    details = json.loads((FOLDER / "images.json").read_text())
    dates = [i["date"] for i in details["images"]]
    assert dates == sorted(set(dates))
    assert sorted(p.stem for p in FOLDER.glob("*.jpg")) == dates
    assert all(i["clear_pct"] >= 100 * MIN_CLEAR for i in details["images"])
    with np.load(FOLDER / "greenness.npz") as saved:
        assert saved["ndvi"].shape == saved["ndmi"].shape == (len(dates), SIZE_PX, SIZE_PX)


def test_the_paddy_harvest_shows_in_the_saved_images():
    details = json.loads((FOLDER / "images.json").read_text())
    with np.load(FOLDER / "greenness.npz") as saved:
        typical = {i["date"]: np.median(v) for i, v in zip(details["images"], saved["ndvi"])}
    assert typical["2026-09-08"] > 80  # paddy fully green
    assert typical["2026-11-22"] < 30  # cut
    assert typical["2026-12-07"] > typical["2026-11-22"]  # wheat coming up

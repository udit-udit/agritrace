"""The scoring must give the answers we can work out by hand."""

import numpy as np
import pytest

from ml.compare import difference_range, labelled_fields, score
from ml.dataset import BOUNDARY, FIELD, UNLABELLED


def mask_with_one_field() -> np.ndarray:
    mask = np.full((20, 20), UNLABELLED)
    mask[4:14, 4:14] = BOUNDARY
    mask[5:13, 5:13] = FIELD  # 64 pixels
    return mask


def test_a_region_that_matches_up_to_the_border_strip_scores_one():
    regions = np.zeros((20, 20), int)
    regions[4:14, 4:14] = 1
    assert score(regions, mask_with_one_field()) == [(1.0, 0.0)]


def test_spilling_past_the_boundary_costs_overlap_and_area():
    regions = np.ones((20, 20), int)  # one region over everything
    [(iou, area)] = score(regions, mask_with_one_field())
    counted = 400 - 36  # everything but the border strip
    assert iou == pytest.approx(64 / counted)
    assert area == pytest.approx((counted - 64) / 64)


def test_no_region_is_a_miss_and_specks_are_not_fields():
    assert score(np.zeros((20, 20), int), mask_with_one_field()) == [(0.0, 1.0)]
    speck = np.full((20, 20), UNLABELLED)
    speck[0:3, 0:3] = FIELD
    assert labelled_fields(speck).max() == 0


def test_the_range_of_an_even_gain_is_that_gain():
    first = [[(0.6, 0.0)], [(0.7, 0.0), (0.5, 0.0)]]
    second = [[(0.5, 0.0)], [(0.6, 0.0), (0.4, 0.0)]]
    assert difference_range(first, second) == [0.1, 0.1]

"""Crop stage rules on made-up curves and on the real fields."""

import pytest

from app.stages import (
    GROWING, HARVESTED, MATURING, NEXT_CROP, STAGES, UNKNOWN, load_season, season_stages, stages,
)

CLEAR = [0.02] * 6


def test_a_normal_paddy_season():
    ndvi = [90, 80, 65, 20, 15, 45]
    ndmi = [45, 40, 25, -15, -20, 5]
    assert stages(ndvi, ndmi, CLEAR) == [GROWING, GROWING, MATURING, HARVESTED, HARVESTED, NEXT_CROP]


def test_growing_ends_at_85_percent_of_the_fields_own_peak():
    # 85% of 80 is 68
    assert stages([80, 68], [40, 40], CLEAR[:2])[-1] == GROWING
    assert stages([80, 67], [40, 40], CLEAR[:2])[-1] == MATURING


@pytest.mark.parametrize("green, moist, expected", [
    (39, 4, HARVESTED),
    (40, 5, MATURING),
    (39, 5, UNKNOWN),  # not green but still moist: perhaps irrigated or flattened
    (40, 4, UNKNOWN),  # green but dry
])
def test_both_signs_must_agree_before_calling_a_harvest(green, moist, expected):
    assert stages([90, green], [45, moist], CLEAR[:2])[-1] == expected


def test_hazy_or_hidden_dates_are_unknown_and_teach_nothing():
    # The hazy 20 looks like a harvest, but the field is fine on the next clear date.
    assert stages([90, 20, 88], [45, -10, 44], [0.02, 0.10, 0.02]) == [GROWING, UNKNOWN, GROWING]
    assert stages([90, None, 88], [45, None, 44], CLEAR[:3]) == [GROWING, UNKNOWN, GROWING]


def test_ground_that_was_never_green_is_not_called_harvested():
    assert stages([20, 22], [-10, -12], CLEAR[:2]) == [UNKNOWN, UNKNOWN]


def test_regrowth_is_measured_from_the_barest_point():
    # 28 is only 9 above the barest 19, so it is still a harvested field; 29 is regrowth.
    assert stages([90, 30, 19, 28], [45, -5, -20, -10], CLEAR[:4])[-1] == HARVESTED
    assert stages([90, 30, 19, 29], [45, -5, -20, -10], CLEAR[:4])[-1] == NEXT_CROP
    # A rise from 10 to 20 is too bare to call a crop.
    assert stages([90, 10, 20], [45, -20, -15], CLEAR[:3])[-1] == HARVESTED


def test_later_images_never_change_an_earlier_stage():
    season = load_season()
    for field in season.fields:
        full = season_stages()[field.id]
        for seen in range(1, len(season.dates) + 1):
            early = stages(field.ndvi[:seen], field.ndmi[:seen], season.haze[:seen])
            assert early == full[:seen]


def hectares(day: str) -> dict[str, float]:
    season = load_season()
    i = season.dates.index(day)
    total = dict.fromkeys(STAGES, 0.0)
    for field in season.fields:
        total[season_stages()[field.id][i]] += field.hectares
    return {stage: area / sum(total.values()) for stage, area in total.items()}


def test_the_real_season_runs_in_the_right_order():
    assert hectares("2026-09-08")[GROWING] > 0.9
    assert hectares("2026-11-22")[HARVESTED] > 0.8
    assert hectares("2026-12-07")[NEXT_CROP] > hectares("2026-11-22")[NEXT_CROP]
    assert hectares("2026-12-22")[UNKNOWN] == 1  # the one hazy image


def test_every_real_field_gets_a_known_label():
    assert {s for row in season_stages().values() for s in row} <= set(STAGES)

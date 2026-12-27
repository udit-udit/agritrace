"""Supply against buyer capacity, on made-up fields that can be added up by hand."""

from app.stages import GROWING as G, HARVESTED as H, NEXT_CROP as N, Field, load_season, season_stages
from app.supply import daily_capacity_kg, supply

DATES = ["2026-10-01", "2026-10-11", "2026-10-16"]


def field(name, hectares):
    return Field(name, hectares, ((30.0, 75.0),), (), ())


FIELDS = [field("A", 2.0), field("B", 4.0), field("C", 8.0)]
LABELS = {"A": [G, H, H], "B": [G, G, H], "C": [G, G, G]}


def test_each_field_counts_once_on_the_first_date_it_looks_cut():
    rows = supply(DATES, [0, 0, 0], FIELDS, LABELS, 1000)
    assert [(r["date"], r["days"], r["likely_t"], r["capacity_t"]) for r in rows] == [
        ("2026-10-11", 10, 9, 10),  # 2 ha x 3.75 / 0.85 = 8.8 t loaded
        ("2026-10-16", 5, 18, 5),  # 4 ha x 3.75 / 0.85
    ]
    assert rows[1]["low_t"] == 12 and rows[1]["high_t"] == 25


def test_a_hazy_date_is_skipped_and_its_days_go_to_the_next_one():
    rows = supply(DATES, [0, 0.5, 0], FIELDS, {"A": [G, G, H], "B": [G, G, H], "C": [G, G, N]}, 1000)
    assert [(r["date"], r["days"], r["likely_t"]) for r in rows] == [("2026-10-16", 15, 26)]


def test_the_real_season_never_counts_a_field_twice():
    season, labels = load_season(), season_stages()
    rows = supply(season.dates, season.haze, season.fields, labels, daily_capacity_kg())
    cut_area = sum(f.hectares for f in season.fields if H in labels[f.id])
    assert abs(sum(r["likely_t"] for r in rows) - cut_area * 3.75 / 0.85) < 10
    assert max(r["likely_t"] / r["capacity_t"] for r in rows) > 3  # the harvest rush

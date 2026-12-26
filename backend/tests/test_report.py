from dataclasses import replace

import pytest

from app.baseline import nearest_first
from app.planner import optimise
from app.report import compare, describe
from app.scenarios import five_farms


def test_report_shows_uncollected_tonnes_and_distance():
    day = five_farms()
    text = describe(day, nearest_first(day))
    assert "simulated" in text
    assert "Uncollected 6.0 t (B Farm B)" in text
    assert "Travel      46.0 km" in text


def table(text):
    """Turn the comparison into {label: [manual, optimised, change]}."""
    rows = [line.rsplit(maxsplit=3) for line in text.splitlines()[1:5]]
    return {label: values for label, *values in rows}


def test_comparison_shows_both_schedules():
    day = five_farms()
    text = compare(day, nearest_first(day), optimise(day))
    assert table(text) == {
        "Collected (t)": ["18.0", "24.0", "+6.0"],
        "Uncollected (t)": ["6.0", "0.0", "-6.0"],
        "Travel (km)": ["46.0", "60.0", "+14.0"],
        "Km per tonne": ["2.56", "2.50", "-0.06"],
    }
    assert "proven best" in text


def test_comparison_does_not_claim_proof_without_one():
    day = five_farms()
    text = compare(day, nearest_first(day), replace(optimise(day), proven_best=False))
    assert "best found" in text and "proven" not in text


def test_comparison_handles_a_day_with_no_trucks():
    day = replace(five_farms(), trucks=())
    assert table(compare(day, nearest_first(day), optimise(day)))["Km per tonne"] == ["n/a", "n/a", "n/a"]


def test_comparison_refuses_an_invalid_schedule():
    day = five_farms()
    plan = optimise(day)
    with pytest.raises(ValueError, match="collected 2 times"):
        compare(day, nearest_first(day), replace(plan, trips=plan.trips + plan.trips[:1]))

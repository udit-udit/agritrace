from collections import Counter

from app.breakdown_benchmark import measure, random_breakdown, summarise
from app.random_days import random_day


def row(morning_kg, nothing_kg, repaired_kg, kept=1, dropped=1):
    return {
        "trips_lost": 1, "morning_missed_kg": morning_kg, "nothing_missed_kg": nothing_kg,
        "repaired_missed_kg": repaired_kg, "nothing_m": 10_000, "repaired_m": 13_000,
        "fair_missed_kg": repaired_kg + 1000, "fair_m": 12_000, "fair_kept": 4, "fair_orders_met": 1,
        "promised": 4, "kept": kept, "promised_dropped": dropped, "buyers": 2,
        "nothing_orders_met": 1, "repaired_orders_met": 2, "proven_best": True, "problems": 0,
    }  # fmt: skip


def test_summary_matches_a_hand_calculation():
    # Losses of 10 t and 2 t, of which 4 t and 2 t are won back: 6 of 12 t is 50%.
    # Averaging the daily shares (40% and 100%) would wrongly give 70%.
    result = summarise([row(0, 10_000, 6000, kept=3, dropped=0), row(1000, 3000, 1000)])
    most = result["most_straw"]
    assert most["recovery_pct"] == 50.0
    assert most["mean_saved_t"] == 3.0
    assert (most["days_better"], most["days_equal"], most["days_worse"]) == (2, 0, 0)
    assert most["mean_extra_km"] == 3.0
    assert most["promised_kept_pct"] == 50.0
    assert most["orders_met_pct"] == 100.0
    assert result["most_straw_dropped_pct"] == 12.5
    assert result["nothing"]["orders_met_pct"] == 50.0
    # The kinder rule saves 1 t less each day here: 4 of 12 t.
    assert result["keep_farms"]["recovery_pct"] == 33.3
    assert result["keep_farms"]["promised_kept_pct"] == 100.0


def test_recovery_is_empty_when_nothing_was_lost():
    assert summarise([row(1000, 1000, 1000)])["most_straw"]["recovery_pct"] is None


def test_breakdowns_are_repeatable_and_spread_over_the_day():
    picks = [random_breakdown(random_day(seed), seed) for seed in range(1, 201)]
    assert picks == [random_breakdown(random_day(seed), seed) for seed in range(1, 201)]
    assert min(Counter(pick.block for pick in picks).values()) > 30


def test_measured_repair_passes_the_checker():
    result = measure(7)
    assert result["problems"] == 0
    assert result["repaired_missed_kg"] <= result["fair_missed_kg"] <= result["nothing_missed_kg"]

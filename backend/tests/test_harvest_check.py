"""The check of the maturing label, on made-up fields where the answer can be counted by hand."""

from app.harvest_check import harvest_check, season_check
from app.stages import GROWING as G, HARVESTED as H, MATURING as M, UNKNOWN as U

DATES = ["2026-10-01", "2026-10-11", "2026-11-10"]
CLEAR = [0.0, 0.0, 0.0]


def test_counts_maturing_against_every_standing_field():
    fields = [[M, H, H]] * 30 + [[M, M, H]] * 10 + [[G, H, H]] * 5 + [[G, G, H]] * 55
    assert harvest_check(DATES, CLEAR, fields)[0] == {
        "date": "2026-10-01", "days": 10, "marked": 40, "marked_cut": 30, "standing": 100, "standing_cut": 35,
    }


def test_cut_fields_and_fields_nobody_can_see_later_are_left_out():
    fields = [[M, H, H]] * 30 + [[H, H, H]] * 7 + [[M, U, H]] * 9
    row = harvest_check(DATES, CLEAR, fields)[0]
    assert (row["marked"], row["standing"]) == (30, 30)


def test_a_harvest_after_the_window_does_not_count():
    # 11 October to 10 November is 30 days, so that date has no row at all.
    assert [row["date"] for row in harvest_check(DATES, CLEAR, [[M, M, H]] * 30)] == ["2026-10-01"]


def test_too_few_maturing_fields_or_a_hazy_follow_up_give_no_row():
    assert harvest_check(DATES, CLEAR, [[M, H, H]] * 29) == []
    assert harvest_check(DATES, [0.0, 0.5, 0.0], [[M, H, H]] * 30) == []


def test_the_real_season():
    rows = {row["date"]: row for row in season_check()}
    early = rows["2026-10-13"]
    assert early["marked_cut"] / early["marked"] > early["standing_cut"] / early["standing"] + 0.3
    peak = rows["2026-10-28"]  # nearly everything is cut, so the label adds nothing here
    assert abs(peak["marked_cut"] / peak["marked"] - peak["standing_cut"] / peak["standing"]) < 0.02

"""Baling hours worked out by hand."""

import pytest

from app.baling import Job, book, first_block_after, ready_hours, work
from app.pickups import Refused, Request, baler_calendar, busy_blocks, make_lots
from app.stages import Field, Season

SQUARE = ((30.25, 75.84), (30.25, 75.842), (30.252, 75.842), (30.252, 75.84))


def test_one_field_rakes_then_bales_then_waits_for_checks():
    # 4 ha rakes in 2 h; two 4 t loads take 1 h each; 2 h to check and load.
    assert ready_hours([Job(4, (4000, 4000))]) == [[5.0, 6.0]]


def test_a_third_field_waits_for_a_baler():
    hours = ready_hours([Job(2, (8000,)), Job(2, (8000,)), Job(2, (4000,))])
    assert hours == [[5.0], [5.0], [7.0]]  # free at 3, then 1 h travel and 1 h baling


def test_a_truck_needs_the_straw_when_its_block_starts():
    assert [first_block_after(h) for h in (3.0, 5.0, 6.0, 7.0)] == [2, 3, 3, 4]


def test_loads_the_baler_cannot_finish_are_reported_as_late():
    season = Season(("d1",), (0.0,), (), "", (Field("A", 4.0, SQUARE, (), ()),))
    stages = {"A": ["harvested"]}
    ready, late = make_lots([Request("A", True, 1, 4, baled=False)], season, stages, "d1")
    assert [lot.first_block for lot in ready] == [3, 4, 4] and late == ()
    ready, late = make_lots([Request("A", True, 1, 3, baled=False)], season, stages, "d1")
    assert [lot.id for lot in ready] == ["A-1"] and [lot.id for lot in late] == ["A-2", "A-3"]
    ready, late = make_lots([Request("A", True, 1, 4)], season, stages, "d1")
    assert [lot.first_block for lot in ready] == [1, 1, 1]


def test_work_pauses_while_the_owner_uses_the_baler():
    # Hours 3 to 6 are kept, so 2 hours of work from hour 2 ends at hour 7.
    assert work(2, 2, frozenset({2})) == 7
    assert work(2, 2, frozenset()) == 4
    assert work(0, 1, frozenset({1, 2})) == 7


def test_a_kept_block_sends_the_job_to_the_other_baler():
    [turn] = book([Job(0, (4000,))], busy=(frozenset({1}), frozenset()))
    assert (turn.baler, turn.end) == (1, 2)


def test_keeping_both_balers_makes_pickups_later():
    season = Season(("d1",), (0.0,), (), "", (Field("A", 1.0, SQUARE, (), ()),))
    ask = [Request("A", True, 1, 4, baled=False)]
    free, _ = make_lots(ask, season, {"A": ["harvested"]}, "d1")
    kept, late = make_lots(ask, season, {"A": ["harvested"]}, "d1", busy_blocks([(1, 1), (2, 1)]))
    assert [lot.first_block for lot in free] == [3] and [lot.first_block for lot in kept] == [4]
    _, late = make_lots(ask, season, {"A": ["harvested"]}, "d1", busy_blocks([(1, 1), (2, 1), (1, 2), (2, 2)]))
    assert len(late) == 1


def test_the_calendar_never_books_a_kept_block():
    field = Field("A", 3.0, SQUARE, (), ())
    busy = busy_blocks([(1, 2), (2, 1), (2, 2)])
    for row in baler_calendar([Request("A", True, 1, 4, baled=False)], {"A": field}, busy):
        assert row["blocks"] and not set(row["blocks"]) & busy[row["baler"] - 1]


def test_an_unknown_baler_is_refused():
    with pytest.raises(Refused, match="no baler 3"):
        busy_blocks([(3, 1)])

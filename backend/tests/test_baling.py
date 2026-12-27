"""Baling hours worked out by hand."""

from app.baling import Job, first_block_after, ready_hours
from app.pickups import Request, make_lots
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

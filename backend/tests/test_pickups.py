"""Which confirmed fields may become pickup jobs, and how they split into truck loads."""

import pytest

from app.pickups import MAX_LOAD_KG, Refused, Request, loads, make_lots, order_kg
from app.stages import Field, Season, load_season, season_stages

SQUARE = ((30.0, 75.0), (30.0, 75.002), (30.002, 75.002), (30.002, 75.0))


def field(name: str, hectares: float) -> Field:
    return Field(name, hectares, SQUARE, (), ())


SEASON = Season(("d1",), (0.0,), (), "", (field("A", 1.0), field("B", 4.0)))
STAGES = {"A": ["maturing"], "B": ["harvested"]}


def ask(name="A", confirmed=True, first=1, last=4) -> Request:
    return Request(name, confirmed, first, last)


def test_a_small_field_is_one_load():
    [lot] = loads(ask(), field("A", 1.0))
    assert (lot.id, lot.mass_kg) == ("A", 4412)  # 3.75 dry tonnes / 0.85
    assert (lot.place.lat, lot.place.lon) == pytest.approx((30.001, 75.001))


def test_a_large_field_splits_into_loads_that_fit_a_truck():
    parts = loads(ask("B"), field("B", 4.0))  # 15 dry tonnes / 0.85
    assert [lot.id for lot in parts] == ["B-1", "B-2", "B-3"]
    assert [lot.mass_kg for lot in parts] == [5883, 5882, 5882]
    odd = loads(ask(), field("A", 5.3))
    assert sum(lot.mass_kg for lot in odd) == order_kg(5.3)
    assert max(lot.mass_kg for lot in odd) <= MAX_LOAD_KG


@pytest.mark.parametrize("requests, reason", [
    ([], "No pickup requests"),
    ([ask("Z")], "No field called"),
    ([ask(), ask()], "listed twice"),
    ([ask(confirmed=False)], "not confirmed"),
    ([ask(first=3, last=2)], "pickup window"),
    ([ask(first=0)], "pickup window"),
])
def test_bad_requests_are_refused(requests, reason):
    with pytest.raises(Refused, match=reason):
        make_lots(requests, SEASON, STAGES, "d1")


@pytest.mark.parametrize("stage", ["growing", "next crop", "unknown"])
def test_only_maturing_or_harvested_fields_can_ask(stage):
    with pytest.raises(Refused, match=stage):
        make_lots([ask()], SEASON, {"A": [stage]}, "d1")


def test_too_many_loads_are_refused():
    big = Season(("d1",), (0.0,), (), "", (field("A", 40.0),))  # 150 t
    with pytest.raises(Refused, match="at most 20"):
        make_lots([ask()], big, {"A": ["maturing"]}, "d1")


def test_real_field_on_a_real_date():
    season, stages = load_season(), season_stages()
    date = "2026-10-28"
    name = next(i for i, row in stages.items() if row[season.dates.index(date)] == "maturing")
    lots = make_lots([ask(name)], season, stages, date)[0]
    assert all(lot.village == f"Field {name}" for lot in lots)
    with pytest.raises(Refused, match="No satellite image"):
        make_lots([ask(name)], season, stages, "2026-10-29")


def test_the_farmers_area_replaces_ours():
    ours = make_lots([ask("B")], SEASON, STAGES, "d1")[0]
    corrected = make_lots([Request("B", True, 1, 4, hectares=2.0)], SEASON, STAGES, "d1")[0]
    assert sum(lot.mass_kg for lot in corrected) == order_kg(2.0)
    assert len(corrected) < len(ours)


@pytest.mark.parametrize("hectares", [1.9, 8.1])
def test_an_area_far_from_the_outline_is_refused(hectares):
    with pytest.raises(Refused, match="2.00 to 8.00 ha"):
        make_lots([Request("B", True, 1, 4, hectares=hectares)], SEASON, STAGES, "d1")

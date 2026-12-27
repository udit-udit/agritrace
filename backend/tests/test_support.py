"""Extra trucks and balers, tried alone and together."""

from fastapi.testclient import TestClient

from app.main import app
from app.scenarios import five_farms
from app.support import option_day

client = TestClient(app)


def test_more_balers_never_open_a_window_later():
    day = five_farms()
    two = {lot.id: lot.first_block for lot in option_day(day, 0, 2).lots}
    three = {lot.id: lot.first_block for lot in option_day(day, 0, 3).lots}
    assert set(two) <= set(three) and all(three[i] <= two[i] for i in two)


def test_an_extra_truck_is_added_to_the_day():
    assert len(option_day(five_farms(), 1, 2).trucks) == len(five_farms().trucks) + 1


def test_the_pair_does_more_than_either_alone_on_the_two_truck_day():
    today, truck, baler, both = client.get("/api/days/two-trucks/support").json()
    assert today["extra_t"] == 0 and today["inr_per_extra_t"] is None
    assert both["extra_t"] > truck["extra_t"] + baler["extra_t"] > 0
    assert both["hire_inr"] == truck["hire_inr"] + baler["hire_inr"]


def test_what_is_made_is_the_extra_income_less_the_hire():
    for row in client.get("/api/days/two-trucks/support").json():
        assert row["extra_income_inr"] == round(row["extra_t"] * 1100)
        assert row["extra_made_inr"] == row["extra_income_inr"] - row["hire_inr"]

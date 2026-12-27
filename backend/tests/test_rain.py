"""Rain advice, with the forecast service replaced so no test needs the internet."""

import pytest
from fastapi.testclient import TestClient

from app import weather
from app.checker import find_problems
from app.main import app
from app.planner import optimise
from app.rain import hit_by_rain, outside, shelter_plans
from app.scenarios import sangrur_day, short_of_trucks

client = TestClient(app)
WET = [{"date": "2026-12-28", "chance_pct": 80, "mm": 6.0, "wet": True, "parts": []}]


def hourly(rain: dict[int, tuple[int, float]], day="2026-12-28") -> dict:
    """The service's answer for one day: dry, except for the given hours."""
    hours = [rain.get(hour, (0, 0.0)) for hour in range(24)]
    return {"hourly": {
        "time": [f"{day}T{hour:02}:00" for hour in range(24)],
        "precipitation_probability": [chance for chance, _ in hours],
        "precipitation": [mm for _, mm in hours],
    }}


@pytest.fixture(autouse=True)
def fresh():
    weather._saved.update(until=0.0, days=None)
    yield
    weather._saved.update(until=0.0, days=None)


@pytest.mark.parametrize("chance, mm, wet", [(80, 6, True), (50, 0.5, True), (90, 0.4, False), (20, 9, False)])
def test_rain_needs_both_a_real_chance_and_a_real_amount(chance, mm, wet):
    assert weather.is_wet({"chance_pct": chance, "mm": mm}) is wet


def test_the_forecast_is_kept_for_an_hour(monkeypatch):
    calls = []
    monkeypatch.setattr(weather, "download", lambda: calls.append(1) or WET)
    weather.forecast(1000), weather.forecast(1000 + 3599)
    assert len(calls) == 1
    weather.forecast(1000 + 3600)
    assert len(calls) == 2


def test_no_forecast_is_made_up_when_the_service_is_down(monkeypatch):
    def down():
        raise OSError("no network")

    monkeypatch.setattr(weather, "download", down)
    assert client.get("/api/forecast").json()["days"] is None


def test_the_store_and_a_truck_shelter_more_and_every_plan_is_legal():
    day = short_of_trucks()
    rows = shelter_plans(day, optimise(day))
    covered = [plan.collected_kg for _, _, plan in rows]
    assert covered == sorted(covered) and covered[-1] > covered[0]
    for _, changed, plan in rows:
        assert find_problems(changed, plan) == []
        weights = [lot.mass_kg for lot in outside(changed, plan)]
        assert weights == sorted(weights, reverse=True)


def test_straw_a_plant_can_take_is_sold_not_stored():
    day = sangrur_day()
    today = optimise(day)
    _, _, plan = shelter_plans(day, today)[1]
    stored = sum(t.mass_kg for t in plan.trips if t.buyer_id == "STORE")
    assert plan.missed_kg == 0 and stored <= 2 * today.missed_kg


def test_a_day_without_locations_is_refused():
    assert client.get("/api/days/five-farms/shelter").status_code == 422
    assert len(client.get("/api/days/two-trucks/shelter").json()) == 3


def test_the_page_is_told_where_to_ask_when_our_server_is_refused(monkeypatch):
    def refused():
        raise OSError("429 Too Many Requests")

    monkeypatch.setattr(weather, "download", refused)
    body = client.get("/api/forecast").json()
    assert body["days"] is None
    assert body["source"].startswith("https://api.open-meteo.com/v1/forecast?latitude=30.25&longitude=75.85")


def test_advice_is_set_against_doing_nothing_in_money():
    nothing, store, truck = client.get("/api/days/two-trucks/shelter").json()
    for row in (nothing, store, truck):
        assert row["at_risk_inr"] == round(sum(load["tonnes"] for load in row["outside"]) * 2400)
    assert (nothing["hire_inr"], store["hire_inr"], truck["hire_inr"]) == (0, 0, 4000)
    assert truck["at_risk_inr"] < nothing["at_risk_inr"]


def test_hours_are_added_up_into_the_blocks_of_the_working_day():
    [day] = weather.read(hourly({5: (90, 1.0), 9: (40, 0.3), 11: (70, 0.4), 20: (30, 2.0)}))
    assert [part["wet"] for part in day["parts"]] == [True, False, True, False, False, False]
    assert (day["parts"][2]["chance_pct"], day["parts"][2]["mm"]) == (70, 0.7)
    assert (day["chance_pct"], day["mm"], day["wet"]) == (90, 3.7, True)


def test_a_day_with_a_missing_hour_is_left_out():
    reply = hourly({})
    reply["hourly"]["precipitation"][23] = None
    assert weather.read(reply) == []


def test_a_browser_can_hand_us_the_reply_it_fetched():
    assert client.post("/api/forecast/read", json=hourly({10: (80, 3.0)})).json() == weather.read(hourly({10: (80, 3.0)}))
    assert client.post("/api/forecast/read", json={"hourly": {"time": ["soon"], "precipitation_probability": [1], "precipitation": [1]}}).status_code == 422


def test_rain_spoils_only_what_is_still_in_the_field_and_stops_only_wet_blocks():
    day = sangrur_day()
    plan = optimise(day)
    dry, noon, night, evening = (hit_by_rain(day, plan, parts) for parts in ([], [3], [0], [5]))
    assert dry["outside_t"] == 0 and dry["trips"] == []
    collected_before = sum(t.mass_kg for t in plan.trips if t.block < 3) / 1000
    assert noon["outside_t"] == pytest.approx(day.requested_kg / 1000 - collected_before)
    assert {trip["block"] for trip in noon["trips"]} == {3}
    assert night["outside_t"] == day.requested_kg / 1000 and night["trips"] == []
    assert evening["outside_t"] == plan.missed_kg / 1000


def test_the_week_is_priced_at_the_sale_price():
    body = client.post("/api/days/sangrur/rain", json={"days": [[], [2, 3]]}).json()
    assert body["days"][0]["at_risk_inr"] == 0
    assert body["days"][1]["at_risk_inr"] == round(body["days"][1]["outside_t"] * 2400)
    assert client.post("/api/days/sangrur/rain", json={"days": [[9]]}).status_code == 422

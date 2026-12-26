from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_days_are_listed():
    ids = [day["id"] for day in client.get("/api/days").json()]
    assert ids == ["five-farms", "sangrur"]


def test_comparison_reports_uncollected_tonnes_and_travel():
    body = client.get("/api/days/five-farms/comparison").json()
    assert body["day"]["simulated"] is True
    assert (body["manual"]["uncollected_t"], body["manual"]["travel_km"]) == (6, 46)
    assert body["manual"]["uncollected_lots"] == ["B"]
    assert (body["optimised"]["uncollected_t"], body["optimised"]["travel_km"]) == (0, 60)
    assert body["optimised"]["proven_best"] is True


def test_sangrur_has_map_positions_for_every_stop():
    day = client.get("/api/days/sangrur/comparison").json()["day"]
    stops = [day["yard"]] + [item["place"] for item in day["lots"] + day["buyers"]]
    assert all(29 < stop["lat"] < 32 and 74 < stop["lon"] < 77 for stop in stops)


def test_unknown_day_gives_a_clear_404():
    reply = client.get("/api/days/mars/comparison")
    assert reply.status_code == 404
    assert "No day called mars" in reply.json()["detail"]


def test_saved_benchmark_is_served():
    body = client.get("/api/benchmark").json()
    assert body["simulated"] is True
    assert all(
        gain["days_less_missed"] + gain["days_equal_missed"] + gain["days_more_missed"] == body["days"]
        for gain in (body["gain_over_manual"], body["gain_over_deadline"])
    )

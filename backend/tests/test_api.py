from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_days_are_listed():
    ids = [day["id"] for day in client.get("/api/days").json()]
    assert ids == ["five-farms", "sangrur", "two-trucks", "moisture"]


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
    # the single days drawn on the page add up to the same summary
    assert len(body["per_day"]) == body["days"]
    assert sum(day["optimised_t"] < day["manual_t"] for day in body["per_day"]) == body["gain_over_manual"]["days_less_missed"]


def test_breakdown_returns_the_repair_and_who_is_affected():
    body = client.get("/api/days/sangrur/breakdown?truck=T1&block=3").json()
    missed = [body[key]["uncollected_t"] for key in ("morning", "do_nothing", "repaired")]
    assert missed == [2.5, 12.8, 7.3]
    assert (body["trips_lost"], body["kept"], body["promised"]) == (2, 2, 3)
    changes = {change["lot"]: change for change in body["changes"]}
    assert set(changes) == {"S06", "S10", "S11"}  # S08 and S09 keep their promised trips
    assert changes["S10"]["after"] is None
    assert (changes["S06"]["before"]["block"], changes["S06"]["after"]["block"]) == (3, 4)


def test_breakdown_with_a_spare_truck():
    body = client.get("/api/days/sangrur/breakdown?truck=T1&block=3&spare=true").json()
    assert body["repaired"]["uncollected_t"] == 2.5
    assert "SPARE" in [truck["id"] for truck in body["day"]["trucks"]]


def test_bad_breakdowns_are_explained():
    assert client.get("/api/days/mars/breakdown?truck=T1&block=1").status_code == 404
    reply = client.get("/api/days/sangrur/breakdown?truck=T9&block=1")
    assert reply.status_code == 422 and "Try: T1, T2, T3" in reply.json()["detail"]
    reply = client.get("/api/days/sangrur/breakdown?truck=T1&block=9")
    assert reply.status_code == 422 and "Try: 1, 2, 3, 4" in reply.json()["detail"]


def test_saved_breakdown_results_are_served():
    body = client.get("/api/breakdowns").json()
    assert body["simulated"] is True
    for rule in (body["most_straw"], body["keep_farms"]):
        assert rule["days_better"] + rule["days_equal"] + rule["days_worse"] == body["days"]
    assert body["days_failing_checker"] == 0


def test_keep_farms_never_cancels_a_pickup_whose_truck_still_works():
    url = "/api/days/sangrur/breakdown?truck=T3&block=1"
    for query, someone_dropped in (("", True), ("&keep_farms=true", False)):
        changes = client.get(url + query).json()["changes"]
        dropped = [c for c in changes if c["before"] and not c["after"] and c["before"]["truck"] != "T3"]
        assert bool(dropped) is someone_dropped

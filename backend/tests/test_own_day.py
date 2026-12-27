"""Days entered by the user: planned like the samples, refused with a clear reason."""

import copy

import pytest
from fastapi.testclient import TestClient

from app.baseline import nearest_first
from app.main import app
from app.own_day import BadDay, OwnDay, build, read_farms
from app.planner import optimise
from app.scenarios import sangrur_day

client = TestClient(app)
HEAD = "name,tonnes,first_block,last_block,latitude,longitude\n"


def sangrur_form() -> dict:
    day = sangrur_day()
    spot = lambda place: {"lat": place.lat, "lon": place.lon}
    return {
        "yard": spot(day.yard),
        "farms": [
            {"name": l.village, "tonnes": l.mass_kg / 1000, "first_block": l.first_block, "last_block": l.last_block, **spot(l.place)}
            for l in day.lots
        ],
        "trucks": [{"capacity_t": t.capacity_kg / 1000} for t in day.trucks],
        "buyers": [
            {"name": b.name, "capacity_t": b.capacity_kg / 1000, "minimum_t": b.minimum_kg / 1000, **spot(b.place)}
            for b in day.buyers
        ],
    }


def test_the_sample_day_typed_in_gives_the_same_answer():
    typed = client.post("/api/own-day/plan", json=sangrur_form()).json()
    sample = client.get("/api/days/sangrur/comparison").json()
    assert typed["day"]["simulated"] is False
    for method in ("manual", "deadline", "optimised"):
        for figure in ("uncollected_t", "travel_km"):
            assert typed[method][figure] == sample[method][figure]


def test_a_large_farm_is_split_into_truck_loads():
    form = sangrur_form()
    form["farms"] = [{**form["farms"][0], "tonnes": 15}]
    day = build(OwnDay.model_validate(form))
    assert [(lot.id, lot.mass_kg) for lot in day.lots] == [("F01-1", 5000), ("F01-2", 5000), ("F01-3", 5000)]


def broken(change) -> dict:
    form = copy.deepcopy(sangrur_form())
    change(form)
    return form


@pytest.mark.parametrize("change, reason", [
    (lambda f: f["farms"][0].update(first_block=3, last_block=2), "ends before it starts"),
    (lambda f: f["farms"][0].update(lat=75.8, lon=30.1), "swapped"),
    (lambda f: f["farms"][0].update(tonnes=200), "truck loads"),
    (lambda f: f["buyers"][0].update(minimum_t=30), "minimum order"),
    (lambda f: f.update(farms=[{**f["farms"][0], **f["yard"]}], buyers=[{**f["buyers"][0], **f["yard"]}]), "same spot"),
])
def test_impossible_days_are_refused_in_plain_words(change, reason):
    reply = client.post("/api/own-day/plan", json=broken(change))
    assert reply.status_code == 422 and reason in reply.json()["detail"]


def test_empty_lists_are_refused():
    for part in ("farms", "trucks", "buyers"):
        assert client.post("/api/own-day/plan", json={**sangrur_form(), part: []}).status_code == 422


def test_csv_farms_are_read_whatever_the_column_order_or_separator():
    [farm] = read_farms("\ufeff" + HEAD + '"Sunam, north",5.2,1,2,30.128,75.799\r\n,,,,,\n')
    assert (farm.name, farm.tonnes, farm.lat) == ("Sunam, north", 5.2, 30.128)
    [other] = read_farms("Longitude;Latitude;Name;Tonnes;First_Block;Last_Block\n75.8;30.1;A;4;1;3\n")
    assert (other.lon, other.last_block) == (75.8, 3)


@pytest.mark.parametrize("text, reason", [
    ("name,tonnes\nA,4\n", "no column called first_block"),
    (HEAD + "A,4,1,2,30.1,75.8\nB,lots,1,2,30.1,75.8\n", "Line 3, tonnes"),
    (HEAD, "no farms"),
    (HEAD + "A,4,1,2,30.1,75.8\n" * 21, "more than 20"),
    ("", "no column"),
])
def test_bad_files_say_what_is_wrong(text, reason):
    with pytest.raises(BadDay, match=reason):
        read_farms(text)


def test_when_time_runs_out_the_optimiser_keeps_the_plan_it_started_from():
    day = sangrur_day()
    manual = nearest_first(day)
    rushed = optimise(day, seconds_per_goal=0, start=manual.trips)
    assert rushed.missed_kg <= manual.missed_kg and not rushed.proven_best

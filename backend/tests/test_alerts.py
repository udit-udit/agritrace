"""Weekly expected straw, worked out by hand."""

from fastapi.testclient import TestClient

from app.alerts import maturing_kg, weekly_need_kg, weeks
from app.main import app
from app.stages import GROWING as G, MATURING as M, Field

client = TestClient(app)


def test_the_need_is_a_week_of_minimum_orders():
    assert weekly_need_kg() == 245_000  # (20 + 15) t x 7


def test_expected_and_rainy_tonnes():
    rows = weeks("2026-10-28", 1_000_000, 1.0, 245_000)
    assert [(r["expected_t"], r["rainy_t"]) for r in rows] == [(250, 0), (450, 250), (200, 450)]
    assert [r["status"] for r in rows] == ["short if it rains", "enough", "short"]
    assert (rows[0]["from"], rows[0]["to"], rows[1]["from"]) == ("2026-10-29", "2026-11-04", "2026-11-05")


def test_only_maturing_fields_are_counted():
    fields = [Field(n, 2.0, ((30.0, 75.0),), (), ()) for n in "AB"]
    assert maturing_kg(fields, {"A": [M], "B": [G]}, 0) == 8824  # 7.5 dry t / 0.85


def test_the_api_answers_for_an_image_date_and_refuses_others():
    reply = client.get("/api/crops/alerts/2026-10-28?share=10")
    assert reply.status_code == 200 and len(reply.json()["weeks"]) == 3
    assert client.get("/api/crops/alerts/2026-10-29").status_code == 404
    assert client.get("/api/crops/alerts/2026-10-28?share=0").status_code == 422

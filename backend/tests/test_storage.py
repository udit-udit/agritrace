"""Orders for covered storage: price, room and refusal."""

from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from app.storage import COVER, ROOM_KG, STORE, Order, answer

client = TestClient(app)
MONDAY = date(2026, 12, 28)


def test_prices_follow_the_stated_rates():
    store, cover = answer([Order(STORE, 7000, MONDAY, 3), Order(COVER, 7000, MONDAY, 3)])["orders"]
    assert (store["move_inr"], store["keep_inr"], store["trucks"]) == (3850, 840, 2)
    assert (cover["total_inr"], cover["trucks"]) == (1050, 0)


def test_a_full_store_refuses_and_names_the_day_but_covers_still_fit():
    day_after = date(2026, 12, 29)
    result = answer([Order(STORE, ROOM_KG - 5000, day_after, 2), Order(STORE, 6000, MONDAY, 2), Order(COVER, 6000, MONDAY, 2)])
    first, second, third = result["orders"]
    assert first["problem"] is None and third["problem"] is None
    assert second["problem"] == "the store has only 5 t of room left on 29 Dec"
    assert max(result["used_t"].values()) <= result["room_t"]  # a refused order takes no room


def test_the_api_checks_an_order():
    good = {"kind": "store", "tonnes": 6, "start": "2026-12-28", "days": 2}
    assert client.post("/api/storage", json={"orders": [good]}).json()["orders"][0]["total_inr"] == 3780
    assert client.post("/api/storage", json={"orders": [{**good, "tonnes": 0}]}).status_code == 422

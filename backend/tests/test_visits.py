"""The list of farmers to visit."""

import csv
import io

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def read(date: str) -> list[dict]:
    reply = client.get(f"/api/crops/visits/{date}.csv")
    assert reply.status_code == 200
    assert f'farmer-visits-{date}.csv' in reply.headers["content-disposition"]
    return list(csv.DictReader(io.StringIO(reply.text)))


def test_lists_exactly_the_maturing_fields_largest_first():
    crops = client.get("/api/crops").json()
    image = [i["date"] for i in crops["images"]].index("2026-10-13")
    maturing = {f["id"] for f in crops["fields"] if f["stages"][image] == "maturing"}
    rows = read("2026-10-13")
    assert {row["field"] for row in rows} == maturing
    sizes = [float(row["hectares"]) for row in rows]
    assert sizes == sorted(sizes, reverse=True)
    assert [int(row["order"]) for row in rows] == list(range(1, len(rows) + 1))
    assert all(float(r["dry_straw_t_low"]) <= float(r["dry_straw_t_likely"]) <= float(r["dry_straw_t_high"]) for r in rows)


def test_a_date_with_nothing_maturing_gives_only_the_headings():
    assert read("2026-09-08") == []


def test_unknown_date_gives_404():
    assert client.get("/api/crops/visits/2026-01-01.csv").status_code == 404

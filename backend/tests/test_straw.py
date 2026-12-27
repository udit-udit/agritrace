import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.straw import as_json, estimate, loaded_kg

client = TestClient(app)


def test_two_hectares_by_hand():
    result = estimate(2)
    assert (result.low_kg, result.likely_kg, result.high_kg) == (5000, 7500, 10500)


@pytest.mark.parametrize("hectares", [0.2, 1, 9.58])
def test_range_is_ordered_and_grows_with_area(hectares):
    small, large = estimate(hectares), estimate(hectares * 2)
    assert 0 < small.low_kg < small.likely_kg < small.high_kg
    assert large.likely_kg == pytest.approx(2 * small.likely_kg, abs=1)


def test_loaded_weight_includes_the_water():
    assert loaded_kg(7680) == 9035  # the worked example: 7.68 / 0.85


def test_no_area_is_refused():
    with pytest.raises(ValueError):
        estimate(0)


def test_field_endpoint_carries_the_estimate_and_its_assumptions():
    field = client.get("/api/crops/fields/F0002").json()
    assert field["straw"] == {**as_json(field["hectares"]), "straw_t_per_ha": [5.0, 7.5], "recovered_share": [0.5, 0.7]}
    assert field["straw"]["likely_t"] == pytest.approx(field["hectares"] * 3.75, abs=0.05)

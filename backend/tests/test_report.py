from app.baseline import nearest_first
from app.report import describe
from app.scenarios import five_farms


def test_report_shows_uncollected_tonnes_and_distance():
    day = five_farms()
    text = describe(day, nearest_first(day))
    assert "simulated" in text
    assert "Uncollected 6.0 t (B Farm B)" in text
    assert "Travel      46.0 km" in text

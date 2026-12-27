"""Weekly heads-up for buyers: will enough straw be coming, from the fields now maturing?

The satellite says a field is maturing, not when it will be cut, and we have no forecast
of that. So the chances below are assumed, for one field to be cut in each of the next
three weeks:

    week 1: 25%    week 2: 45%    week 3: 20%    later: 10%

    expected tonnes in a week = straw in maturing fields x share of farmers who sell here
                                x chance for that week

Rain holds back all nearby fields at once, so their luck does not average out. The rainy
case moves every field one week later together.

Each field is in one week or later, so no straw is counted twice. Fields already cut are
left out, because we cannot know whether their straw is still there.
"""

from datetime import date, timedelta

from .pickup_plan import sangrur_day
from .stages import MATURING
from .straw import estimate, loaded_kg

WEEK_CHANCE = (0.25, 0.45, 0.20)
ENOUGH, AT_RISK, SHORT = "enough", "short if it rains", "short"


def weekly_need_kg() -> int:
    """The invented buyers' minimum orders, every day for a week."""
    return 7 * sum(buyer.minimum_kg for buyer in sangrur_day().buyers)


def maturing_kg(fields, labels, image: int) -> int:
    """Likely loaded straw in all fields marked maturing on one image."""
    return loaded_kg(sum(estimate(f.hectares).likely_kg for f in fields if labels[f.id][image] == MATURING))


def weeks(day: str, standing_kg: int, share: float, need_kg: int) -> list[dict]:
    """Three weeks after an image date: expected straw, the rainy case and the verdict."""
    start = date.fromisoformat(day)
    delayed = (0.0, *WEEK_CHANCE[:-1])
    rows = []
    for n, (chance, late) in enumerate(zip(WEEK_CHANCE, delayed)):
        expected = standing_kg * share * chance
        rainy = standing_kg * share * late
        # Rain can also push straw into a later week, so the dry case is judged first.
        status = SHORT if expected < need_kg else AT_RISK if rainy < need_kg else ENOUGH
        rows.append({
            "week": n + 1,
            "from": str(start + timedelta(days=7 * n + 1)),
            "to": str(start + timedelta(days=7 * n + 7)),
            "expected_t": round(expected / 1000),
            "rainy_t": round(rainy / 1000),
            "need_t": round(need_kg / 1000),
            "status": status,
        })
    return rows

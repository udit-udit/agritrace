"""Ways a farmer can sell the straw, and what each one leaves in their pocket. All mock.

    net per tonne = price - preparation - transport - handling and storage
    net for the field = net per tonne x loaded tonnes

An offer that clears the field after the farmer's last day is shown, with the reason,
but cannot be chosen. The rest are sorted by what this farmer cares about: each of
money, an early clear field and early payment becomes a score from 0 (worst offer) to
1 (best), and the farmer's weights combine them. A measure on which all offers tie is
skipped. The score only sorts the list; the farmer chooses.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Terms:
    name: str
    price: int  # rupees per tonne, as are the three costs
    preparation: int
    transport: int
    handling: int
    cleared_day: int  # days after the straw is ready until the field is empty
    paid_day: int  # days until the money is expected

    @property
    def net_per_t(self) -> int:
        return self.price - self.preparation - self.transport - self.handling


DIRECT, BANK, LOCAL = "direct", "bank", "local"
OFFERS = {
    DIRECT: Terms("Direct to a plant", 2400, 650, 550, 100, 4, 6),
    BANK: Terms("Through the straw bank", 2700, 650, 700, 350, 1, 12),
    LOCAL: Terms("Local pickup", 1800, 650, 0, 0, 2, 3),
}
MEASURES = ("money", "clear", "paid")
EVEN = {measure: 1 for measure in MEASURES}


def measured(terms: Terms) -> dict[str, int]:
    """Every measure with higher meaning better, so days count backwards."""
    return {"money": terms.net_per_t, "clear": -terms.cleared_day, "paid": -terms.paid_day}


def compare(tonnes: float, clear_by: int, weights: dict[str, int] = EVEN) -> list[dict]:
    """All offers for one field: those that meet the deadline first, best score on top."""
    allowed = [key for key, terms in OFFERS.items() if terms.cleared_day <= clear_by]
    values = {key: measured(OFFERS[key]) for key in allowed}
    scores = {key: 0.0 for key in allowed}
    total = 0
    for measure in MEASURES:
        column = [values[key][measure] for key in allowed]
        if not column or min(column) == max(column) or not weights[measure]:
            continue
        total += weights[measure]
        for key in allowed:
            scores[key] += weights[measure] * (values[key][measure] - min(column)) / (max(column) - min(column))
    rows = [
        {
            "offer": key,
            "name": terms.name,
            "price": terms.price,
            "preparation": terms.preparation,
            "transport": terms.transport,
            "handling": terms.handling,
            "net_per_t": terms.net_per_t,
            "net_inr": round(terms.net_per_t * tonnes),
            "cleared_day": terms.cleared_day,
            "paid_day": terms.paid_day,
            "score": round(scores[key] / total, 2) if key in allowed and total else None,
            "problem": None if key in allowed else f"the field would be clear on day {terms.cleared_day}, after day {clear_by}",
        }
        for key, terms in OFFERS.items()
    ]
    return sorted(rows, key=lambda r: (r["problem"] is not None, -(r["score"] or 0), -r["net_per_t"]))

"""When a large or doubtful order must be inspected before any truck leaves.

The rule applies to a farmer's whole order, however many truck loads it splits into.
The limits and the price are demo values that a real buyer agreement would set.

    needed    the order weighs 10 t or more, or is worth INR 25,000 or more, or the
              farmer's area differs from our satellite outline by over 20%
    waiting   needed and not yet recorded: a truck slot is held, but it may not be driven
    passed    released, up to the block the inspector signs for
    failed    nothing from this field is planned, whatever its size
"""

from dataclasses import dataclass

LIMIT_KG = 10_000
LIMIT_INR = 25_000
PRICE_INR_PER_T = 2_400  # mock price, only used to decide on inspection
AREA_GAP = 0.20

NOT_NEEDED, WAITING, PASSED, FAILED = "not needed", "waiting", "passed", "failed"
RECORDS = (None, PASSED, FAILED)


@dataclass(frozen=True)
class Check:
    status: str
    reasons: tuple[str, ...]
    value_inr: int


def check(order_kg: int, outline_ha: float, farmer_ha: float, record: str | None) -> Check:
    if record not in RECORDS:
        raise ValueError(f"An inspection record is {PASSED} or {FAILED}, not {record}")
    value = round(order_kg * PRICE_INR_PER_T / 1000)
    reasons = []
    if order_kg >= LIMIT_KG:
        reasons.append(f"the order is {LIMIT_KG // 1000} t or more")
    if value >= LIMIT_INR:
        reasons.append(f"it is worth INR {LIMIT_INR:,} or more")
    if abs(farmer_ha - outline_ha) > AREA_GAP * outline_ha:
        reasons.append("the area differs from the satellite outline by over 20%")
    if record == FAILED:
        status = FAILED
    elif record == PASSED:
        status = PASSED
    else:
        status = WAITING if reasons else NOT_NEEDED
    return Check(status, tuple(reasons), value)

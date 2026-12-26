"""How much paddy straw a field could give a buyer. An estimate, not a measurement.

The satellite measures area only. The two figures that turn area into tonnes are
assumptions we chose for the demo, so the answer is given as a range:

    straw left by paddy     5 to 7.5 tonnes of dry straw per hectare
    share a baler picks up  50% to 70%

    low    = hectares x 5    x 0.5   (2.5 t per hectare)
    middle = hectares x 6.25 x 0.6   (3.75 t per hectare)
    high   = hectares x 7.5  x 0.7   (5.25 t per hectare)
"""

from dataclasses import dataclass

STRAW_T_PER_HA = (5.0, 7.5)
RECOVERED_SHARE = (0.5, 0.7)


@dataclass(frozen=True)
class Estimate:
    low_kg: int
    likely_kg: int
    high_kg: int


def estimate(hectares: float) -> Estimate:
    if hectares <= 0:
        raise ValueError("A field needs a positive area")
    low, high = STRAW_T_PER_HA
    low_share, high_share = RECOVERED_SHARE
    return Estimate(
        round(hectares * low * low_share * 1000),
        round(hectares * (low + high) / 2 * (low_share + high_share) / 2 * 1000),
        round(hectares * high * high_share * 1000),
    )


def as_json(hectares: float) -> dict:
    result = estimate(hectares)
    return {
        "low_t": round(result.low_kg / 1000, 1),
        "likely_t": round(result.likely_kg / 1000, 1),
        "high_t": round(result.high_kg / 1000, 1),
        "straw_t_per_ha": STRAW_T_PER_HA,
        "recovered_share": RECOVERED_SHARE,
    }

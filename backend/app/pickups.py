"""Pickup requests made by farmers from the crop map. Mock only: nothing is booked.

A satellite cannot tell that straw is ready, so a field becomes a job only when
the farmer confirms it. The farmer can also correct the area, because our outlines are
not surveyed. A field usually holds more straw than one truck, so its likely loaded
weight is split into equal truck loads.
"""

from dataclasses import dataclass, replace
from math import ceil

from .baling import Job, first_block_after, ready_hours
from .inspection import PASSED, RECORDS
from .models import Lot, Place
from .offers import DIRECT, OFFERS
from .stages import HARVESTED, MATURING, Field, Season
from .straw import estimate, loaded_kg

BLOCKS = (1, 2, 3, 4)
MAX_LOAD_KG = 6000  # the largest truck
MAX_LOADS = 20  # keeps one planning run short on a free server
# Growing fields are too early. After the next crop appears, the window has passed.
CAN_ASK = (MATURING, HARVESTED)


# A corrected area outside this share of our outline means the outline is the wrong field.
AREA_LIMITS = (0.5, 2.0)


class Refused(ValueError):
    """A request that cannot become a job, with the reason in plain words."""


@dataclass(frozen=True)
class Request:
    field_id: str
    confirmed: bool
    first_block: int
    last_block: int
    hectares: float | None = None  # the farmer's own figure, when ours is wrong
    inspection: str | None = None  # "passed" or "failed", once an inspector has looked
    release_until: int | None = None  # last block the inspector's release is good for
    offer: str = DIRECT  # the farmer's choice; planning never changes it
    clear_by: int | None = None  # days the farmer has to empty the field
    baled: bool = True  # if not, a baler has to work before any load can leave


def centre(field: Field) -> Place:
    """The average corner: close enough for road distances of several kilometres."""
    latitudes, longitudes = zip(*field.outline)
    return Place(sum(latitudes) / len(latitudes), sum(longitudes) / len(longitudes))


def order_kg(hectares: float) -> int:
    """Likely loaded weight of all the straw from a field of this size."""
    return loaded_kg(estimate(hectares).likely_kg)


def last_block(request: Request) -> int:
    """A signed release runs out, so it can shorten the farmer's pickup window."""
    if request.inspection != PASSED or request.release_until is None:
        return request.last_block
    if request.release_until < request.first_block:
        raise Refused(
            f"Field {request.field_id}: the release ends at block {request.release_until}, "
            f"before the pickup window starts. Inspect again or change the window"
        )
    return min(request.last_block, request.release_until)


def loads(request: Request, field: Field) -> list[Lot]:
    total = order_kg(request.hectares or field.hectares)
    count = ceil(total / MAX_LOAD_KG)
    share, extra = divmod(total, count)
    return [
        Lot(
            field.id if count == 1 else f"{field.id}-{n + 1}",
            f"Field {field.id}",
            share + (n < extra),
            request.first_block,
            last_block(request),
            centre(field),
            request.offer,
        )
        for n in range(count)
    ]


def after_baling(orders: list[tuple[Request, float, list[Lot]]]) -> tuple[list[Lot], list[Lot]]:
    """Move pickup windows to when the baler is done; loads it cannot finish in time are late."""
    waiting = [order for order in orders if not order[0].baled]
    hours = ready_hours([Job(area, tuple(lot.mass_kg for lot in lots)) for _, area, lots in waiting])
    ready = {lot.id: first_block_after(hour) for (_, _, lots), times in zip(waiting, hours) for lot, hour in zip(lots, times)}
    on_time, late = [], []
    for _, _, lots in orders:
        for lot in lots:
            first = max(lot.first_block, ready.get(lot.id, lot.first_block))
            if first <= lot.last_block:
                on_time.append(replace(lot, first_block=first))
            else:
                late.append(lot)
    return on_time, late


def make_lots(
    requests: list[Request], season: Season, stage_of: dict[str, list[str]], date: str
) -> tuple[tuple[Lot, ...], tuple[Lot, ...]]:
    """Check every request against what was known on the date, and turn it into truck loads.

    Returns the loads that can be ready inside their window, and those a baler would finish too late.
    """
    if date not in season.dates:
        raise Refused(f"No satellite image for {date}")
    if not requests:
        raise Refused("No pickup requests yet")
    image = season.dates.index(date)
    fields = {field.id: field for field in season.fields}
    orders: list[tuple[Request, float, list[Lot]]] = []
    seen = set()
    for request in requests:
        field = fields.get(request.field_id)
        if field is None:
            raise Refused(f"No field called {request.field_id}")
        if field.id in seen:
            raise Refused(f"Field {field.id} is listed twice")
        seen.add(field.id)
        if not request.confirmed:
            raise Refused(f"Field {field.id}: the farmer has not confirmed the harvest")
        stage = stage_of[field.id][image]
        if stage not in CAN_ASK:
            raise Refused(f"Field {field.id} looks {stage} on {date}, so no pickup can be requested")
        if not (request.first_block in BLOCKS and request.last_block in BLOCKS and request.first_block <= request.last_block):
            raise Refused(f"Field {field.id}: choose a pickup window between blocks {BLOCKS[0]} and {BLOCKS[-1]}")
        if request.inspection not in RECORDS:
            raise Refused(f"Field {field.id}: an inspection is passed or failed")
        terms = OFFERS.get(request.offer)
        if terms is None:
            raise Refused(f"Field {field.id}: choose one of the offers")
        if request.clear_by is not None and terms.cleared_day > request.clear_by:
            raise Refused(
                f"Field {field.id}: {terms.name.lower()} clears the field on day {terms.cleared_day}, "
                f"after day {request.clear_by}"
            )
        if request.hectares is not None:
            least, most = (field.hectares * share for share in AREA_LIMITS)
            if not least <= request.hectares <= most:
                raise Refused(
                    f"Field {field.id}: {request.hectares:g} ha is too far from the {field.hectares:g} ha outline. "
                    f"Enter {least:.2f} to {most:.2f} ha, or choose another field"
                )
        orders.append((request, request.hectares or field.hectares, loads(request, field)))
    count = sum(len(lots) for _, _, lots in orders)
    if count > MAX_LOADS:
        raise Refused(f"That is {count} truck loads. One planning day takes at most {MAX_LOADS}")
    on_time, late = after_baling(orders)
    return tuple(on_time), tuple(late)

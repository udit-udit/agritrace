"""What each buyer gets from a schedule: how much, when and from how far."""

from dataclasses import dataclass

from .models import Plan, Scenario


@dataclass(frozen=True)
class BuyerResult:
    id: str
    delivered_kg: int
    short_kg: int  # how far below the minimum order
    capacity_used: float  # 0 to 1
    arrivals_kg: dict[int, int]  # block -> mass collected in that block
    km_per_tonne: float | None


def buyer_results(day: Scenario, plan: Plan) -> list[BuyerResult]:
    results = []
    for buyer in day.buyers:
        trips = [trip for trip in plan.trips if trip.buyer_id == buyer.id]
        delivered = sum(trip.mass_kg for trip in trips)
        results.append(
            BuyerResult(
                id=buyer.id,
                delivered_kg=delivered,
                short_kg=max(0, buyer.minimum_kg - delivered),
                capacity_used=delivered / buyer.capacity_kg if buyer.capacity_kg else 0.0,
                arrivals_kg={b: sum(t.mass_kg for t in trips if t.block == b) for b in day.blocks},
                km_per_tonne=sum(t.distance_m for t in trips) / delivered if delivered else None,
            )
        )
    return results

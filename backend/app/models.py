"""Core records shared by every scheduler.

Mass is in kilograms and distance in metres, both whole numbers, so that plans
can be compared exactly and passed to an integer solver without rounding.
"""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Place:
    lat: float
    lon: float


@dataclass(frozen=True)
class Lot:
    """Straw from one farm that must leave in a single truck trip."""

    id: str
    village: str
    mass_kg: int
    first_block: int
    last_block: int
    place: Place | None = None
    # How the farmer chose to sell it. Only a buyer of the same kind may receive it.
    channel: str = "direct"
    moisture_pct: float | None = None  # water as a share of loaded weight, if measured

    def __post_init__(self):
        if self.mass_kg <= 0:
            raise ValueError(f"Lot {self.id}: mass must be positive")
        if self.first_block > self.last_block:
            raise ValueError(f"Lot {self.id}: pickup window ends before it starts")

    def is_open(self, block: int) -> bool:
        return self.first_block <= block <= self.last_block


@dataclass(frozen=True)
class Truck:
    id: str
    capacity_kg: int
    blocks: frozenset[int]

    def __post_init__(self):
        if self.capacity_kg <= 0:
            raise ValueError(f"Truck {self.id}: capacity must be positive")


@dataclass(frozen=True)
class Buyer:
    id: str
    name: str
    capacity_kg: int
    place: Place | None = None
    # The least this buyer needs today. A target for the optimiser, not a hard limit.
    minimum_kg: int = 0
    channel: str = "direct"
    # For a store that fills up: the most that may have arrived by the end of block 1, 2, ...
    room_by_block: tuple[int, ...] | None = None
    # The wettest straw this buyer takes. None means any.
    max_moisture_pct: float | None = None

    def __post_init__(self):
        if self.capacity_kg < 0:
            raise ValueError(f"Buyer {self.id}: capacity cannot be negative")
        if not 0 <= self.minimum_kg <= self.capacity_kg:
            raise ValueError(f"Buyer {self.id}: minimum order must be between 0 and capacity")

    def accepts(self, lot: Lot) -> bool:
        """Right kind of sale, and dry enough. Unmeasured straw is refused where a limit exists."""
        if lot.channel != self.channel:
            return False
        if self.max_moisture_pct is None:
            return True
        return lot.moisture_pct is not None and lot.moisture_pct <= self.max_moisture_pct


@dataclass(frozen=True)
class Scenario:
    """One planning day. trip_m holds the full trip length for a lot and buyer."""

    name: str
    blocks: tuple[int, ...]
    lots: tuple[Lot, ...]
    trucks: tuple[Truck, ...]
    buyers: tuple[Buyer, ...]
    trip_m: dict[tuple[str, str], int]
    yard: Place | None = None

    def __post_init__(self):
        for kind, items in (("lot", self.lots), ("truck", self.trucks), ("buyer", self.buyers)):
            ids = [item.id for item in items]
            if len(ids) != len(set(ids)):
                raise ValueError(f"Duplicate {kind} id")
        for lot in self.lots:
            for buyer in self.buyers:
                if self.trip_m.get((lot.id, buyer.id), 0) <= 0:
                    raise ValueError(f"No trip distance from {lot.id} to {buyer.id}")

    @property
    def requested_kg(self) -> int:
        return sum(lot.mass_kg for lot in self.lots)


@dataclass(frozen=True)
class Trip:
    truck_id: str
    lot_id: str
    buyer_id: str
    block: int
    mass_kg: int
    distance_m: int


@dataclass(frozen=True)
class Plan:
    method: str
    requested_kg: int
    trips: tuple[Trip, ...] = field(default_factory=tuple)
    # True only when the solver proved that no better plan exists for this model.
    proven_best: bool = False

    @property
    def collected_kg(self) -> int:
        return sum(trip.mass_kg for trip in self.trips)

    @property
    def missed_kg(self) -> int:
        return self.requested_kg - self.collected_kg

    @property
    def distance_m(self) -> int:
        return sum(trip.distance_m for trip in self.trips)

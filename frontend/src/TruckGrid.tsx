import { buyerName, type Day, lotName, type Plan, type Trip, truckColour } from "./api";

type Mark = { className: string; note: string };
type Props = {
  day: Day;
  plan: Plan;
  /** Optional colour and wording for a trip or an empty slot. */
  mark?: (truck: string, block: number, trip?: Trip) => Mark | undefined;
  /** When given, trips can be pointed at and chosen, to find them on the map. */
  pick?: { chosen: string | null; onChoose: (lot: string | null) => void; onPoint: (lot: string | null) => void };
};

/** Trucks down the side, time blocks across the top. */
export default function TruckGrid({ day, plan, mark, pick }: Props) {
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  return (
    <div className="scroll">
      <table className="grid">
        <thead>
          <tr>
            <th>Truck</th>
            {day.blocks.map((block, n) => (
              <th key={block}>
                Block {block}
                <small>
                  hours {n * 3} to {n * 3 + 3}
                </small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {day.trucks.map((truck) => (
            <tr key={truck.id}>
              <th>
                <i className="swatch" style={{ background: truckColour(day, truck.id) }} /> {truck.id}
                <small>carries {truck.capacity_t} t</small>
              </th>
              {day.blocks.map((block) => {
                const trip = plan.trips.find((t) => t.truck === truck.id && t.block === block);
                const extra = mark?.(truck.id, block, trip);
                const words = trip && (
                  <>
                    <b>{lotName(lots.get(trip.lot)!)}</b>
                    <small>
                      {trip.tonnes} t to {buyerName(day, trip.buyer)}
                    </small>
                    <small>{trip.km} km</small>
                    {extra && <em>{extra.note}</em>}
                  </>
                );
                return (
                  <td key={block} className={extra?.className ?? (trip ? "trip" : "idle")}>
                    {trip && pick ? (
                      <button
                        aria-pressed={pick.chosen === trip.lot}
                        onClick={() => pick.onChoose(pick.chosen === trip.lot ? null : trip.lot)}
                        onPointerEnter={(event) => event.pointerType === "mouse" && pick.onPoint(trip.lot)}
                        onPointerLeave={() => pick.onPoint(null)}
                      >
                        {words}
                      </button>
                    ) : (
                      (words ?? extra?.note ?? "Free")
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

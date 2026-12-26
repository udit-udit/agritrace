import { type Day, lotName, type Plan, type Trip } from "./api";

type Mark = { className: string; note: string };
type Props = {
  day: Day;
  plan: Plan;
  /** Optional colour and wording for a trip or an empty slot. */
  mark?: (truck: string, block: number, trip?: Trip) => Mark | undefined;
};

/** Trucks down the side, time blocks across the top. */
export default function TruckGrid({ day, plan, mark }: Props) {
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  return (
    <div className="scroll">
      <table className="grid">
        <thead>
          <tr>
            <th>Truck</th>
            {day.blocks.map((block) => (
              <th key={block}>Block {block}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {day.trucks.map((truck) => (
            <tr key={truck.id}>
              <th>
                {truck.id}
                <small>carries {truck.capacity_t} t</small>
              </th>
              {day.blocks.map((block) => {
                const trip = plan.trips.find((t) => t.truck === truck.id && t.block === block);
                const extra = mark?.(truck.id, block, trip);
                return (
                  <td key={block} className={extra?.className ?? (trip ? "trip" : "idle")}>
                    {trip ? (
                      <>
                        <b>{lotName(lots.get(trip.lot)!)}</b>
                        <small>
                          {trip.tonnes} t to {trip.buyer}, {trip.km} km
                        </small>
                        {extra && <em>{extra.note}</em>}
                      </>
                    ) : (
                      (extra?.note ?? "Free")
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

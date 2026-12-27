import { type Day, lotName, type Method, METHOD_KEYS, METHODS, type Plan } from "./api";

/** Which straw each plant can take, and what each plan sends it. Shown only when plants have limits. */
export default function Moisture({ day, plans }: { day: Day; plans: Record<Method, Plan> }) {
  const limited = day.buyers.filter((buyer) => buyer.max_moisture_pct !== null && buyer.max_moisture_pct < 100);
  if (!limited.length) return null;
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const plants = [...day.buyers].sort((a, b) => (a.max_moisture_pct ?? 100) - (b.max_moisture_pct ?? 100));

  return (
    <>
      <h3>Moisture: which plant takes which straw</h3>
      <div className="scroll">
        <table className="proof">
          <thead>
            <tr>
              <th>Plant</th>
              <th>Takes up to</th>
              <th>Could take</th>
              {METHOD_KEYS.map((key) => (
                <th key={key}>{METHODS[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plants.map((plant) => {
              const limit = plant.max_moisture_pct ?? 100;
              return (
                <tr key={plant.id}>
                  <td>{plant.name}</td>
                  <td>{limit < 100 ? `${limit}%` : "any"}</td>
                  <td>{day.lots.filter((lot) => limit >= 100 || (lot.moisture_pct !== null && lot.moisture_pct <= limit)).length} farms</td>
                  {METHOD_KEYS.map((key) => {
                    const sent = plans[key].trips.filter((trip) => trip.buyer === plant.id).map((trip) => lots.get(trip.lot)!);
                    return (
                      <td key={key}>
                        <b>{sent.reduce((sum, lot) => sum + lot.tonnes, 0).toFixed(1)} t</b>
                        <small>{sent.map((lot) => `${lotName(lot)} ${lot.moisture_pct}%`).join(", ") || "nothing"}</small>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="note">
        A load goes only to a plant that accepts its moisture. Sending dry straw to a plant that would take wet straw can leave the wet
        straw with no buyer, so the optimiser matches all loads together.
      </p>
    </>
  );
}

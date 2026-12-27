import { buyerName, type Day, lotName, type Method, METHODS, type Plan } from "./api";

/** Every load at its own moisture, in the row of the plant it goes to. The green band is what that plant accepts. */
export default function Moisture({ day, plan, method }: { day: Day; plan: Plan; method: Method }) {
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const plants = [...day.buyers].sort((a, b) => (a.max_moisture_pct ?? 100) - (b.max_moisture_pct ?? 100));
  const rows = [
    ...plants.map((plant) => ({
      key: plant.id,
      name: buyerName(day, plant.id),
      limit: plant.max_moisture_pct ?? 100,
      loads: plan.trips.filter((trip) => trip.buyer === plant.id).map((trip) => lots.get(trip.lot)!),
    })),
    { key: "left", name: "Left behind", limit: 0, loads: plan.uncollected_lots.map((id) => lots.get(id)!) },
  ];
  // The scale covers only the moisture levels of this day, so that loads 1% apart can be told apart.
  const levels = [...day.lots.map((lot) => lot.moisture_pct ?? 0), ...plants.map((plant) => plant.max_moisture_pct ?? 100).filter((pct) => pct < 100)];
  const low = Math.max(0, Math.min(...levels) - 2);
  const high = Math.max(...levels) + 2;
  const at = (pct: number) => `${Math.max(0, Math.min(100, (100 * (pct - low)) / (high - low)))}%`;
  const ticks = Array.from({ length: 21 }, (_, n) => n * 5).filter((pct) => pct >= low && pct <= high);

  return (
    <>
      <p>
        Dry straw can go anywhere, wet straw almost nowhere. Each bale sits at its own moisture, in the row of the plant that gets it
        under the {METHODS[method].toLowerCase()} plan.
      </p>
      <div className="scroll">
        <ul className="wetness">
          {rows.map((row) => (
            <li key={row.key} className={row.key === "left" ? "left" : ""}>
              <div>
                <b>{row.name}</b>
                <small>
                  {row.key === "left" ? "" : row.limit >= 100 ? "takes any straw, " : `takes up to ${row.limit}%, `}
                  {row.loads.reduce((sum, lot) => sum + lot.tonnes, 0).toFixed(1)} t
                </small>
              </div>
              <div className="scale">
                {row.key !== "left" && <i className="band" style={{ width: at(row.limit) }} />}
                {row.loads.map((lot, n) => (
                  <span key={lot.id} title={`${lotName(lot)}: ${lot.tonnes} t at ${lot.moisture_pct}%`} style={{ left: at(lot.moisture_pct ?? 0), animationDelay: `${n * 80}ms` }}>
                    <i className="bale" aria-hidden="true" />
                    <small>
                      {lot.id}
                      <br />
                      {lot.moisture_pct}%
                    </small>
                  </span>
                ))}
              </div>
            </li>
          ))}
          <li className="ticks" aria-hidden="true">
            <div />
            <div className="scale">
              {ticks.map((pct) => (
                <small key={pct} style={{ left: at(pct) }}>
                  {pct}%
                </small>
              ))}
            </div>
          </li>
        </ul>
      </div>
      <p className="note">
        A load goes only to a plant that accepts its moisture. Sending dry straw to a plant that would take wet straw can leave the wet
        straw with no buyer, so the optimiser matches all loads together. Moisture levels and limits are invented.
      </p>
    </>
  );
}

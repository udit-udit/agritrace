import { useState } from "react";
import { type Comparison, lotName, METHOD_KEYS, METHODS, type Method } from "./api";
import RouteMap from "./RouteMap";
import Versus from "./Versus";

export default function ScheduleView({ day, ...plans }: Comparison) {
  const { manual, optimised } = plans;
  const [method, setMethod] = useState<Method>("optimised");
  const [block, setBlock] = useState<number | null>(null);
  const plan = plans[method];
  const saved = manual.uncollected_t - optimised.uncollected_t;
  const extraKm = optimised.travel_km - manual.travel_km;
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));

  return (
    <>
      <h2>
        Our plan collects {saved.toFixed(1)} t more straw than the manual one
        {extraKm > 0 && ` for ${extraKm.toFixed(0)} km more driving`}
      </h2>
      <Versus
        results={plans}
        rows={[
          { label: "Straw left uncollected", value: (p) => p.uncollected_t, unit: " t" },
          { label: "Travel distance", value: (p) => p.travel_km, unit: " km" },
          { label: "Travel per tonne", value: (p) => p.km_per_tonne, unit: " km", places: 2 },
        ]}
      />
      <p className="note">
        Manual sends each truck on its shortest available trip. Deadline first takes the farm whose window closes soonest,
        then the bigger load.{" "}
        {optimised.proven_best
          ? "The optimised plan is proven best for this model."
          : "The optimised plan is the best found in the time limit."}
      </p>

      <div className="heading">
        <h2>Who goes where</h2>
        <div role="group" aria-label="Schedule shown">
          {METHOD_KEYS.map((key) => (
            <button key={key} aria-pressed={method === key} onClick={() => setMethod(key)}>
              {METHODS[key]}
            </button>
          ))}
        </div>
      </div>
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
                  return (
                    <td key={block} className={trip ? "trip" : "idle"}>
                      {trip ? (
                        <>
                          <b>{lotName(lots.get(trip.lot)!)}</b>
                          <small>
                            {trip.tonnes} t to {trip.buyer}, {trip.km} km
                          </small>
                        </>
                      ) : (
                        "Free"
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {day.yard && (
        <>
          <div className="heading">
            <h3>Trips on the map</h3>
            <label>
              Show{" "}
              <select value={block ?? ""} onChange={(e) => setBlock(e.target.value ? Number(e.target.value) : null)}>
                <option value="">All blocks</option>
                {day.blocks.map((b) => (
                  <option key={b} value={b}>
                    Block {b}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <RouteMap day={day} plan={plan} block={block} />
        </>
      )}

      <h3>Left in the field</h3>
      {plan.uncollected_lots.length === 0 ? (
        <p>Nothing. Every lot is collected.</p>
      ) : (
        <ul className="missed">
          {plan.uncollected_lots.map((id) => {
            const lot = lots.get(id)!;
            return (
              <li key={id}>
                <b>{lotName(lot)}</b>
                , {lot.tonnes} t, could be collected in{" "}
                {lot.first_block === lot.last_block
                  ? `block ${lot.first_block} only`
                  : `blocks ${lot.first_block} to ${lot.last_block}`}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

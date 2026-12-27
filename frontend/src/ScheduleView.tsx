import { useState } from "react";
import { type Comparison, lotName, METHOD_KEYS, METHODS, type Method } from "./api";
import Fairness from "./Fairness";
import Fragility from "./Fragility";
import Moisture from "./Moisture";
import RouteMap from "./RouteMap";
import TruckGrid from "./TruckGrid";
import Versus from "./Versus";

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

export default function ScheduleView({ day, fair, ...plans }: Comparison) {
  const { manual, optimised } = plans;
  const [method, setMethod] = useState<Method>("optimised");
  const [block, setBlock] = useState<number | null>(null);
  const plan = plans[method];
  const saved = manual.uncollected_t - optimised.uncollected_t;
  const extraKm = optimised.travel_km - manual.travel_km;
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));

  const villages = new Set(day.lots.map((lot) => lot.village)).size;

  return (
    <>
      <p className="intro">
        {count(day.lots.length, "load")} of straw from {count(villages, "village")} must leave the field before each farmer's deadline.{" "}
        {count(day.trucks.length, "truck")} can make one trip in each of {day.blocks.length} time blocks of 3 hours, to{" "}
        {count(day.buyers.length, "buyer")}. We plan the same day three ways.
      </p>
      <h2>
        {saved > 0 ? `Our plan collects ${saved.toFixed(1)} t more straw than the manual one` : "Our plan collects as much straw as the manual one"}
        {extraKm >= 0.5 && ` for ${extraKm.toFixed(0)} km more driving`}
        {extraKm <= -0.5 && ` with ${(-extraKm).toFixed(0)} km less driving`}
      </h2>
      <Versus
        columns={METHODS}
        ours="optimised"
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
      <TruckGrid day={day} plan={plan} />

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
                {lot.moisture_pct !== null && `, ${lot.moisture_pct}% moisture`}
                {day.buyers.every((b) => b.max_moisture_pct !== null && (lot.moisture_pct === null || lot.moisture_pct > b.max_moisture_pct)) &&
                  ". Too wet for every plant: dry it or find another use"}
              </li>
            );
          })}
        </ul>
      )}

      <Moisture day={day} plans={plans} />

      <Fairness plans={plans} fair={fair} />

      <Fragility plans={plans} />
    </>
  );
}

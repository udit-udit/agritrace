import { useState } from "react";
import { type Breakdown, type Day, lotName, type Plan, type Trip, useApi } from "./api";
import TruckGrid from "./TruckGrid";
import Versus from "./Versus";

const COLUMNS = { morning: "Morning plan", do_nothing: "Do nothing", repaired: "Repaired" };

function headline({ morning, do_nothing, repaired, truck, trips_lost }: Breakdown, keepFarms: boolean) {
  const saved = do_nothing.uncollected_t - repaired.uncollected_t;
  const lost = repaired.uncollected_t - morning.uncollected_t;
  if (trips_lost === 0) return `${truck} had no trips left, so the plan still works`;
  if (saved < 0.05 && keepFarms)
    return `The ${lost.toFixed(1)} t lost with ${truck} cannot be saved without dropping another farm`;
  if (saved < 0.05) return `No remaining truck can save the ${lost.toFixed(1)} t lost with ${truck}`;
  if (lost < 0.05) return `The repair saves all ${saved.toFixed(1)} t that ${truck} would have collected`;
  return `The repair saves ${saved.toFixed(1)} t, but ${lost.toFixed(1)} t is still lost`;
}

const describe = (trip: Trip | null) =>
  trip ? `Block ${trip.block}, ${trip.truck} to ${trip.buyer}` : "Not collected";

function message(before: Trip | null, after: Trip | null) {
  if (!after) return "Pickup cancelled";
  if (!before) return `New pickup in block ${after.block}`;
  if (before.block !== after.block) return `Pickup moves to block ${after.block}`;
  return before.truck !== after.truck ? `Same time, ${after.truck} will come` : `Same time, straw goes to ${after.buyer}`;
}

function Result({ data, keepFarms }: { data: Breakdown; keepFarms: boolean }) {
  const { day, morning, repaired, truck, block, changes } = data;
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const changed = new Set(changes.map((change) => change.lot));
  const dropped = changes.filter(({ before, after }) => before && !after && before.truck !== truck);
  const shortBuyers = repaired.buyers.filter((buyer) => buyer.short_t > 0);

  return (
    <>
      <h2 aria-live="polite">{headline(data, keepFarms)}</h2>
      <Versus<keyof typeof COLUMNS, Plan>
        columns={COLUMNS}
        ours="repaired"
        results={data}
        rows={[
          { label: "Straw left uncollected", value: (p) => p.uncollected_t, unit: " t" },
          { label: "Below buyers' minimum orders", value: (p) => p.buyers.reduce((sum, b) => sum + b.short_t, 0), unit: " t" },
          { label: "Travel distance", value: (p) => p.travel_km, unit: " km" },
        ]}
      />
      <p className="note">
        Do nothing means cancelling the rest of {truck}'s trips.{" "}
        {data.promised > 0 && `The repair keeps ${data.kept} of the ${data.promised} later trips that still had a truck. `}
        {repaired.proven_best ? "It is proven best for this model." : "It is the best found in the time limit."}
      </p>
      {dropped.length > 0 && (
        <p role="alert">
          Dropped to make room for heavier loads, although their own truck still works:{" "}
          <b>{dropped.map(({ lot }) => lotName(lots.get(lot)!)).join(", ")}</b>. To prevent this, tick “Keep every farm whose
          truck still works”.
        </p>
      )}
      {shortBuyers.map((buyer) => (
        <p role="alert" key={buyer.id}>
          Warning: {buyer.id} will be {buyer.short_t.toFixed(1)} t below its minimum order.
        </p>
      ))}

      <h2>Repaired schedule</h2>
      <TruckGrid
        day={day}
        plan={repaired}
        mark={(id, b, trip) => {
          if (id === truck && b >= block) return { className: "broken", note: "Broken down" };
          if (!trip) return id === "SPARE" && b < block ? { className: "idle", note: "Not hired yet" } : undefined;
          if (b < block) return { className: "done", note: "Finished" };
          return changed.has(trip.lot) ? { className: "changed", note: "Changed" } : { className: "trip", note: "As planned" };
        }}
      />

      <h2>Farmers to call</h2>
      {changes.length === 0 ? (
        <p>Nobody. No pickup has changed.</p>
      ) : (
        <div className="scroll">
          <table className="calls">
            <thead>
              <tr>
                <th>Farm</th>
                <th>Tell them</th>
                <th>Before</th>
                <th>Now</th>
              </tr>
            </thead>
            <tbody>
              {changes.map(({ lot, before, after }) => (
                <tr key={lot} className={after ? "" : "cancelled"}>
                  <th>
                    {lotName(lots.get(lot)!)}
                    <small>{lots.get(lot)!.tonnes} t</small>
                  </th>
                  <td>
                    <b>{message(before, after)}</b>
                  </td>
                  <td>{describe(before)}</td>
                  <td>{describe(after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {morning.uncollected_lots.some((id) => repaired.uncollected_lots.includes(id)) && (
        <p className="note">
          Already missed in the morning plan:{" "}
          {morning.uncollected_lots
            .filter((id) => repaired.uncollected_lots.includes(id))
            .map((id) => lotName(lots.get(id)!))
            .join(", ")}
          .
        </p>
      )}
    </>
  );
}

export default function BreakdownView({ dayId, day }: { dayId: string; day: Day }) {
  const [truck, setTruck] = useState(day.trucks[0].id);
  const [block, setBlock] = useState(day.blocks[Math.floor(day.blocks.length / 2)]);
  const [spare, setSpare] = useState(false);
  const [keepFarms, setKeepFarms] = useState(false);
  const query = new URLSearchParams({
    truck,
    block: String(block),
    spare: String(spare),
    keep_farms: String(keepFarms),
  });
  const { data, error } = useApi<Breakdown>(`/api/days/${dayId}/breakdown?${query}`);

  return (
    <>
      <form className="controls" onSubmit={(event) => event.preventDefault()}>
        <label>
          Truck that breaks down
          <select value={truck} onChange={(event) => setTruck(event.target.value)}>
            {day.trucks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id}, carries {t.capacity_t} t
              </option>
            ))}
          </select>
        </label>
        <label>
          When it fails
          <select value={block} onChange={(event) => setBlock(Number(event.target.value))}>
            {day.blocks.map((b) => (
              <option key={b} value={b}>
                Start of block {b}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={spare} onChange={(event) => setSpare(event.target.checked)} />
          Hire a spare 6 t truck
        </label>
        <label className="check">
          <input type="checkbox" checked={keepFarms} onChange={(event) => setKeepFarms(event.target.checked)} />
          Keep every farm whose truck still works
        </label>
      </form>
      {error ? (
        <p role="alert">Could not repair the plan. {error}.</p>
      ) : !data ? (
        <p role="status">Repairing the plan…</p>
      ) : (
        <Result data={data} keepFarms={keepFarms} />
      )}
    </>
  );
}

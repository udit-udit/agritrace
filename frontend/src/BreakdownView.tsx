import { useState } from "react";
import { type Breakdown, buyerName, type Day, lotName, type Plan, type Trip, truckColour, useApi } from "./api";
import { Hero, Part, Switch } from "./Page";
import { SceneRow } from "./Scene";
import TruckGrid from "./TruckGrid";
import Versus from "./Versus";

const COLUMNS = { morning: "Morning plan", do_nothing: "Do nothing", repaired: "Repaired" };

function headline({ morning, do_nothing, repaired, truck, trips_lost }: Breakdown, keepFarms: boolean) {
  const saved = do_nothing.uncollected_t - repaired.uncollected_t;
  const lost = repaired.uncollected_t - morning.uncollected_t;
  if (trips_lost === 0) return `${truck} had no trips left, so the plan still works`;
  if (saved < 0.05 && keepFarms)
    return `The ${lost.toFixed(1)}\u00a0t lost with ${truck} cannot be saved without dropping another farm`;
  if (saved < 0.05) return `No remaining truck can save the ${lost.toFixed(1)}\u00a0t lost with ${truck}`;
  if (lost < 0.05) return `The repair saves all ${saved.toFixed(1)}\u00a0t that ${truck} would have collected`;
  return `The repair saves ${saved.toFixed(1)}\u00a0t, but ${lost.toFixed(1)}\u00a0t is still lost`;
}

const describe = (day: Day, trip: Trip | null) =>
  trip ? `Block ${trip.block}, ${trip.truck} to ${buyerName(day, trip.buyer)}` : "Not collected";

function message(day: Day, before: Trip | null, after: Trip | null) {
  if (!after) return "Pickup cancelled";
  if (!before) return `New pickup in block ${after.block}`;
  if (before.block !== after.block) return `Pickup moves to block ${after.block}`;
  return before.truck !== after.truck ? `Same time, ${after.truck} will come` : `Same time, straw goes to ${buyerName(day, after.buyer)}`;
}

function Result({ data, keepFarms }: { data: Breakdown; keepFarms: boolean }) {
  const { day, morning, repaired, truck, block, changes } = data;
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const changed = new Set(changes.map((change) => change.lot));
  const dropped = changes.filter(({ before, after }) => before && !after && before.truck !== truck);
  const shortBuyers = repaired.buyers.filter((buyer) => buyer.short_t > 0);

  return (
    <>
      <Part title="How much does the repair save?">
      <p className="result" aria-live="polite">
        {headline(data, keepFarms)}.
      </p>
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
          Warning: {buyerName(day, buyer.id)} will be {buyer.short_t.toFixed(1)} t below its minimum order.
        </p>
      ))}

      </Part>
      <Part title="Who drives where now">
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

      </Part>
      <Part title="Which farmers to call">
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
                    <b>{message(day, before, after)}</b>
                  </td>
                  <td>{describe(day, before)}</td>
                  <td>{describe(day, after)}</td>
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
      </Part>
    </>
  );
}

export default function BreakdownView({ dayId, day, morning }: { dayId: string; day: Day; morning: Plan }) {
  const [truck, setTruck] = useState<string | null>(null); // nothing is broken until someone says so
  const [block, setBlock] = useState(day.blocks[Math.floor(day.blocks.length / 2)]);
  const [spare, setSpare] = useState(false);
  const [keepFarms, setKeepFarms] = useState(false);
  const query = new URLSearchParams({
    truck: truck ?? "",
    block: String(block),
    spare: String(spare),
    keep_farms: String(keepFarms),
  });
  const { data, error } = useApi<Breakdown>(truck === null ? null : `/api/days/${dayId}/breakdown?${query}`);

  const shown = truck === null ? morning : data?.repaired;
  const spareTrips = shown?.trips.filter((trip) => trip.truck === "SPARE") ?? [];
  const crew = [...day.trucks, ...(spare && truck ? [{ id: "SPARE", capacity_t: 6 }] : [])];
  const most = Math.max(...crew.map((t) => t.capacity_t));
  const looks = crew.map((t) => ({
    colour: t.id === "SPARE" ? "#e8b56a" : truckColour(day, t.id),
    size: 0.75 + 0.45 * Math.sqrt(t.capacity_t / most),
    loads: shown?.trips.filter((trip) => trip.truck === t.id).length ?? 0,
    broken: t.id === truck,
  }));

  return (
    <>
      <Hero
        title={truck ? `${truck} has broken down` : "All trucks are running"}
        intro={
          <p>
            {truck
              ? `Finished trips stay as they are, and the rest of the day is planned again around it. Press ${truck} again to mark it as fixed.`
              : "Has one broken down? Press it, and the rest of the day is planned again around it."}
          </p>
        }
      >
        {truck && <form className="hero-tools" onSubmit={(event) => event.preventDefault()}>
          <Switch label="When it failed" options={day.blocks.map((b) => [b, `Failed in block ${b}`])} value={block} onChange={setBlock} />
          <label className="check">
            <input type="checkbox" checked={spare} onChange={(event) => setSpare(event.target.checked)} />
            Hire a spare 6 t truck
          </label>
          <label className="check">
            <input type="checkbox" checked={keepFarms} onChange={(event) => setKeepFarms(event.target.checked)} />
            Keep every farm whose truck still works
          </label>
        </form>}
        <SceneRow
          of="trucks"
          shape={JSON.stringify(looks)}
          live={{ trucks: looks }}
          stands={crew.map((t) => {
            const trips = shown?.trips.filter((trip) => trip.truck === t.id) ?? [];
            const words = [`carries ${t.capacity_t} t`, `${trips.length} ${trips.length === 1 ? "trip" : "trips"} ${truck ? "in the repaired plan" : "today"}`];
            return t.id === "SPARE"
              ? { key: t.id, name: "Spare truck", big: spareTrips.length ? "Helping" : "Not needed", lines: words }
              : { key: t.id, name: t.id, big: t.id === truck ? "Broken down" : "Running", lines: words, pressed: t.id === truck, onPress: () => setTruck(t.id === truck ? null : t.id) };
          })}
        />
        <p className="key">The bales inside each ring are the loads that truck collects over the whole day.</p>
      </Hero>
      {truck === null ? (
        <Part title="Today's plan, with nothing broken">
          <p>
            <b>{morning.collected_t.toFixed(1)} t</b> collected in {morning.trips.length} trips and {morning.travel_km} km of driving.
          </p>
          <TruckGrid day={day} plan={morning} />
        </Part>
      ) : error ? (
        <p role="alert">Could not repair the plan. {error}.</p>
      ) : !data ? (
        <p role="status">Repairing the plan…</p>
      ) : (
        <Result data={data} keepFarms={keepFarms} />
      )}
    </>
  );
}

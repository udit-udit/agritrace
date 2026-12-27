import { useState } from "react";
import { type Day, lotName, type Plan, truckColour } from "./api";
import { Hero, Part } from "./Page";
import { SceneRow } from "./Scene";
import TruckGrid from "./TruckGrid";

type Choice = { priority: boolean; truck: string; block: string; reason: string };
type Result = { free: Plan; controlled: Plan };
const NONE: Choice = { priority: false, truck: "", block: "", reason: "" };

/** Put loads first or pin them to a truck, and see what that costs before using it. */
export default function DispatcherView({ dayId, day }: { dayId: string; day: Day }) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [answer, setAnswer] = useState<{ body: string; result?: Result; error?: string }>({ body: "" });
  const [busy, setBusy] = useState(false);
  const of = (id: string) => choices[id] ?? NONE;
  const change = (id: string, part: Partial<Choice>) => setChoices((old) => ({ ...old, [id]: { ...(old[id] ?? NONE), ...part } }));

  const body = JSON.stringify({
    priority: day.lots.filter((lot) => of(lot.id).priority).map((lot) => lot.id),
    locks: day.lots
      .filter((lot) => of(lot.id).truck)
      .map((lot) => ({ lot: lot.id, truck: of(lot.id).truck, block: Number(of(lot.id).block), reason: of(lot.id).reason })),
  });

  const replan = async () => {
    setBusy(true);
    try {
      const reply = await fetch(`/api/days/${dayId}/dispatch`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const json = await reply.json().catch(() => null);
      if (!reply.ok) throw new Error(typeof json?.detail === "string" ? json.detail : `The server answered ${reply.status}`);
      setAnswer({ body, result: json });
    } catch (problem) {
      setAnswer({ body, error: (problem as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const current = answer.body === body ? answer : undefined;
  const result = current?.result;
  const names = (ids: string[]) => ids.map((id) => lotName(day.lots.find((lot) => lot.id === id)!)).join(", ");
  const dropped = result ? result.controlled.uncollected_lots.filter((id) => !result.free.uncollected_lots.includes(id)) : [];
  const gained = result ? result.free.uncollected_lots.filter((id) => !result.controlled.uncollected_lots.includes(id)) : [];

  const locked = (id: string) => day.lots.filter((lot) => of(lot.id).truck === id);
  const most = Math.max(...day.trucks.map((truck) => truck.capacity_t));
  const looks = day.trucks.map((truck) => ({ colour: truckColour(day, truck.id), size: 0.75 + 0.45 * Math.sqrt(truck.capacity_t / most), loads: locked(truck.id).length }));

  return (
    <>
      <Hero title="The dispatcher has the last word" intro={<p>
        Tick a farm to collect it first, or lock it to a truck and time, with the reason. Limits on windows, trucks and buyers still
        apply, so an impossible lock is refused.
      </p>}>
        <SceneRow
          of="trucks"
          shape={JSON.stringify(looks)}
          live={{ trucks: looks }}
          stands={day.trucks.map((truck) => ({
            key: truck.id,
            name: truck.id,
            big: locked(truck.id).length ? `${locked(truck.id).length} locked` : "Free to plan",
            lines: [`carries ${truck.capacity_t} t`, locked(truck.id).map((lot) => `${lotName(lot)} in block ${of(lot.id).block}`).join(", ") || "lock a farm to it below"],
          }))}
        />
        <p className="key">Lock a farm to a truck in the table and its bale appears inside that truck's ring.</p>
      </Hero>
      <Part title="Which farms come first?">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          replan();
        }}
      >
        <div className="scroll">
          <table className="locks">
            <thead>
              <tr>
                <th>Farm</th>
                <th>Tonnes</th>
                <th>Blocks</th>
                <th>First</th>
                <th>Lock to truck</th>
                <th>In block</th>
                <th>Reason for lock</th>
              </tr>
            </thead>
            <tbody>
              {day.lots.map((lot) => {
                const choice = of(lot.id);
                const blocks = day.blocks.filter((b) => b >= lot.first_block && b <= lot.last_block);
                return (
                  <tr key={lot.id}>
                    <th>{lotName(lot)}</th>
                    <td>{lot.tonnes} t</td>
                    <td>
                      {lot.first_block} to {lot.last_block}
                    </td>
                    <td>
                      <input type="checkbox" aria-label={`Collect ${lotName(lot)} first`} checked={choice.priority} onChange={(e) => change(lot.id, { priority: e.target.checked })} />
                    </td>
                    <td>
                      <select
                        aria-label={`Truck for ${lotName(lot)}`}
                        value={choice.truck}
                        onChange={(e) => change(lot.id, { truck: e.target.value, block: choice.block || String(blocks[0]) })}
                      >
                        <option value="">Not locked</option>
                        {day.trucks.map((truck) => (
                          <option key={truck.id}>{truck.id}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select aria-label={`Block for ${lotName(lot)}`} disabled={!choice.truck} value={choice.block} onChange={(e) => change(lot.id, { block: e.target.value })}>
                        {!choice.truck && <option value="">-</option>}
                        {blocks.map((b) => (
                          <option key={b}>{b}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input aria-label={`Reason for locking ${lotName(lot)}`} maxLength={80} disabled={!choice.truck} required={!!choice.truck} value={choice.reason} onChange={(e) => change(lot.id, { reason: e.target.value })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="go">
          <button type="submit" className="main" disabled={busy}>
            {busy ? "Planning…" : "Replan with these"}
          </button>
          <button type="button" onClick={() => setChoices({})}>
            Clear all
          </button>
        </p>
      </form>
      </Part>
      <div aria-live="polite">
        {current?.error && <p role="alert">Not saved. {current.error}.</p>}
        {result && (
          <Part title="What your choices change">
            <p>
              <b>
                {result.controlled.uncollected_t} t left
              </b>{" "}
              (was {result.free.uncollected_t} t) and <b>{result.controlled.travel_km} km</b> of driving (was {result.free.travel_km} km).
              {gained.length > 0 && <> Now collected: {names(gained)}.</>}
              {dropped.length > 0 && <> No longer collected: {names(dropped)}.</>}
            </p>
            {!result.controlled.proven_best && <p className="note">This is the best plan found in the time limit, not proven best.</p>}
            <TruckGrid day={day} plan={result.controlled} />
          </Part>
        )}
      </div>
    </>
  );
}

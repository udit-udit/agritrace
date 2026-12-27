import { useEffect, useState } from "react";
import { type Day, shortDate, type Trip } from "./api";
import Inspections, { type Inspection } from "./Inspections";
import { savedBusy } from "./balers";
import { OFFER_NAMES } from "./Offers";
import type { PickupAsk } from "./PickupForm";

type Result = {
  day: Day;
  plan: { trips: (Trip & { held: boolean })[]; collected_t: number; held_t: number; uncollected_t: number; travel_km: number };
  inspections: Inspection[];
  left: { lot: string; tonnes: number; reason: string }[];
  local: { lot: string; tonnes: number; held: boolean }[];
  bank: { capacity_t: number; blocks: { block: number; in_t: number; out_t: number; fullest_t: number; stock_t: number }[] } | null;
};

type Props = {
  date: string;
  requests: PickupAsk[];
  onRemove: (field: string) => void;
  onRecord: (field: string, record: Partial<PickupAsk>) => void;
  onClear: () => void;
};

/** The dispatcher's side: which truck collects each confirmed field, and what is left. */
export default function PickupPlan({ date, requests, onRemove, onRecord, onClear }: Props) {
  const [busy] = useState(savedBusy); // set on the Balers tab
  const body = JSON.stringify({ date, requests, baler_busy: busy });
  const [answer, setAnswer] = useState<{ body: string; result?: Result; error?: string }>({ body: "" });

  useEffect(() => {
    const request = new AbortController();
    fetch("/api/pickups/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: request.signal })
      .then(async (reply) => {
        const json = await reply.json();
        if (!reply.ok) throw new Error(typeof json.detail === "string" ? json.detail : `The server answered ${reply.status}`);
        setAnswer({ body, result: json });
      })
      .catch((problem: Error) => {
        if (!request.signal.aborted) setAnswer({ body, error: problem.message });
      });
    return () => request.abort();
  }, [body]);

  const [problem, setProblem] = useState("");
  const download = async () => {
    setProblem("");
    try {
      const reply = await fetch("/api/pickups/tripsheet", { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (!reply.ok) throw new Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await reply.blob());
      link.download = `trip-sheet-${date}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      setProblem("The trip sheet could not be downloaded. Please try again.");
    }
  };

  const { result, error } = answer.body === body ? answer : { result: undefined, error: undefined };

  return (
    <section className="pickups" aria-live="polite">
      <h3>Pickup plan from the {shortDate(date)} image</h3>
      <ul className="asked">
        {requests.map((ask) => (
          <li key={ask.field}>
            Field {ask.field}, {ask.hectares} ha, blocks {ask.first_block} to {ask.last_block}, {OFFER_NAMES[ask.offer].toLowerCase()}
            {!ask.baled && ", not yet baled"}{" "}
            <button onClick={() => onRemove(ask.field)} aria-label={`Remove field ${ask.field}`}>
              Remove
            </button>
          </li>
        ))}
        {requests.length > 1 && (
          <li>
            <button onClick={onClear}>Clear the list</button>
          </li>
        )}
      </ul>
      <p className="note">The list is kept in this browser, so it is still here after a refresh.</p>
      {error ? (
        <p role="alert">{error}.</p>
      ) : !result ? (
        <p role="status">Planning the trucks…</p>
      ) : (
        <>
          {result.day.lots.length === 0 ? (
            <p>
              <b>None of our trucks is needed for this list.</b>
            </p>
          ) : (
            <p>
              <b>
                {result.plan.collected_t.toFixed(1)} t scheduled, {result.plan.uncollected_t.toFixed(1)} t left
              </b>
              , {result.plan.travel_km} km of driving.
              {result.plan.held_t > 0 && <> Of the scheduled straw, <b>{result.plan.held_t.toFixed(1)} t is held</b> for inspection.</>}
            </p>
          )}
          {busy.length > 0 && requests.some((ask) => !ask.baled) && (
            <p className="note">
              Baling works around {busy.length} {busy.length === 1 ? "block" : "blocks"} the owner has kept. See the <a href="#balers">Balers</a> tab.
            </p>
          )}
          <Inspections orders={result.inspections} requests={requests} onRecord={onRecord} />
          {result.plan.trips.some((trip) => !trip.held) && (
            <p>
              <button className="download" onClick={download}>
                Download trip sheet (CSV)
              </button>
            </p>
          )}
          {problem && <p role="alert">{problem}</p>}
          {result.plan.trips.length > 0 && (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Block</th>
                    <th>Truck</th>
                    <th>Load</th>
                    <th>Tonnes</th>
                    <th>Buyer</th>
                    <th>km</th>
                  </tr>
                </thead>
                <tbody>
                  {result.plan.trips.map((trip) => (
                    <tr key={trip.lot}>
                      <td>{trip.block}</td>
                      <td>{trip.truck}</td>
                      <td>
                        {trip.lot}
                        {trip.held && <small className="held">held</small>}
                      </td>
                      <td>{trip.tonnes.toFixed(1)}</td>
                      <td>{result.day.buyers.find((buyer) => buyer.id === trip.buyer)!.name}</td>
                      <td>{trip.km}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.bank && (
            <>
              <h4>Straw bank stock, room for {result.bank.capacity_t} t</h4>
              <div className="scroll">
                <table className="stock">
                  <thead>
                    <tr>
                      <th>Block</th>
                      <th>In</th>
                      <th>Fullest</th>
                      <th>Out</th>
                      <th>Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.bank.blocks.map((row) => (
                      <tr key={row.block}>
                        <td>{row.block}</td>
                        <td>{row.in_t.toFixed(1)}</td>
                        <td>{row.fullest_t.toFixed(1)}</td>
                        <td>{row.out_t.toFixed(1)}</td>
                        <td>{row.stock_t.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.plan.held_t > 0 && <p className="note">Held loads are counted as arriving, to keep their room.</p>}
            </>
          )}
          {result.local.length > 0 && (
            <ul className="local">
              {result.local.map((load) => (
                <li key={load.lot}>
                  <b>Load {load.lot}</b> ({load.tonnes.toFixed(1)} t) goes to the local buyer, who brings their own transport
                  {load.held && ", after it passes inspection"}.
                </li>
              ))}
            </ul>
          )}
          {result.left.length > 0 && (
            <ul className="missed">
              {result.left.map((load) => (
                <li key={load.lot}>
                  <b>Load {load.lot}</b> ({load.tonnes.toFixed(1)} t) is not scheduled: {load.reason}.
                </li>
              ))}
            </ul>
          )}
          <p className="note">
            Trucks, buyers and the yard are invented. Tonnes are loaded weights estimated from field area, and each field's straw is split into loads of
            up to 6 t.
          </p>
        </>
      )}
    </section>
  );
}

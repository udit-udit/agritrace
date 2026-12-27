import { useEffect, useState } from "react";
import { shortDate } from "./api";
import { BALERS, type Busy, keepBusy, savedBusy } from "./balers";
import { BLOCKS } from "./PickupForm";
import { type PickupList, rawList } from "./savedList";

type Booking = { field: string; baler: number; blocks: number[]; past_day: boolean };
type Load = { lot: string; tonnes: number; reason: string };
type Answer = { bookings: Booking[]; left: Load[] };
const INR_PER_BLOCK = 1500; // the invented INR 6,000 a day of backend/app/support.py, over 4 blocks
const LATE = "the baler cannot finish it inside its pickup window";

/** The machine owner's side: keep time for yourself, hire out the rest. */
export default function BalersView() {
  const [busy, setBusy] = useState(savedBusy);
  const [list] = useState<PickupList>(rawList);
  const waiting = list.requests.some((ask) => !ask.baled);
  const body = JSON.stringify({ date: list.date, requests: list.requests, baler_busy: busy });
  const [answer, setAnswer] = useState<{ body: string; result?: Answer; error?: string }>({ body: "" });

  useEffect(() => keepBusy(busy), [busy]);
  useEffect(() => {
    if (!waiting) return;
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
  }, [body, waiting]);

  const current = answer.body === body ? answer : undefined;
  const bookings = current?.result?.bookings ?? [];
  const late = (current?.result?.left ?? []).filter((load) => load.reason === LATE);
  const kept = (baler: number, block: number) => busy.some(([a, b]) => a === baler && b === block);
  const toggle = (baler: number, block: number) =>
    setBusy((old): Busy => (kept(baler, block) ? old.filter(([a, b]) => a !== baler || b !== block) : [...old, [baler, block]]));
  const fields = (baler: number, block: number) => bookings.filter((b) => b.baler === baler && b.blocks.includes(block)).map((b) => b.field);
  const hired = BALERS.flatMap((baler) => BLOCKS.filter((block) => fields(baler, block).length > 0)).length;

  return (
    <>
      <h2>Baler owner's calendar</h2>
      <p>
        Press a block to keep the baler for your own fields, and press again to release it. Farmers' baling is booked only into free
        blocks, and their pickups move to match.
      </p>
      <div className="scroll">
        <table className="grid">
          <thead>
            <tr>
              <th>Baler</th>
              {BLOCKS.map((block) => (
                <th key={block}>
                  Block {block} <small>hours {(block - 1) * 3} to {block * 3}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BALERS.map((baler) => (
              <tr key={baler}>
                <th>Baler {baler}</th>
                {BLOCKS.map((block) => {
                  const own = kept(baler, block);
                  const booked = fields(baler, block);
                  return (
                    <td key={block} className={own ? "changed" : booked.length ? "trip" : "idle"}>
                      <button aria-pressed={own} aria-label={`Keep baler ${baler} in block ${block}`} onClick={() => toggle(baler, block)}>
                        {own ? "My own use" : booked.length ? "Booked" : "Free"}
                      </button>
                      {booked.length > 0 && <small>{booked.join(", ")}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div aria-live="polite">
        {!waiting ? (
          <p>
            No farmer has asked for baling yet. On the <a href="#crops">Crop map</a>, tick "The straw still needs raking and baling" when
            requesting a pickup.
          </p>
        ) : current?.error ? (
          <p role="alert">Could not book the balers. {current.error}.</p>
        ) : !current ? (
          <p role="status">Booking the balers…</p>
        ) : (
          <>
            <p>
              <b>
                {hired} {hired === 1 ? "block" : "blocks"} hired out, INR {(hired * INR_PER_BLOCK).toLocaleString("en-IN")}
              </b>{" "}
              for pickups from the {shortDate(list.date)} list.
            </p>
            {late.length > 0 && (
              <p role="alert">
                {late.length} {late.length === 1 ? "load" : "loads"} ({late.reduce((sum, load) => sum + load.tonnes, 0).toFixed(1)} t) cannot be
                baled in time: {late.map((load) => load.lot).join(", ")}.
              </p>
            )}
          </>
        )}
      </div>
      <p className="note">
        Two invented balers, hired at an invented INR {INR_PER_BLOCK.toLocaleString("en-IN")} a block. Travel and baling both use the
        baler's time. Kept blocks are saved in this browser only.
      </p>
    </>
  );
}

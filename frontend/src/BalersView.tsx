import { useEffect, useState } from "react";
import { shortDate } from "./api";
import { BALERS, type Busy, keepBusy, savedBusy } from "./balers";
import HireView from "./HireView";
import { Hero, Part, Switch } from "./Page";
import { BLOCKS, pickupBody, usePickupPlan } from "./pickups";
import { SceneRow } from "./Scene";
import { type PickupList, rawList } from "./savedList";

const INR_PER_BLOCK = 1500; // the invented INR 6,000 a day of backend/app/support.py, over 4 blocks
const LATE = "the baler cannot finish it inside its pickup window";

/** Two sides of the same machines: a farmer who needs one, and an owner who has some. */
export default function BalersView() {
  const [side, setSide] = useState<"hire" | "own">("hire");
  return (
    <>
      <div className="sides">
        <Switch<"hire" | "own">
          label="Which side are you on?"
          options={[
            ["hire", "I need a baler"],
            ["own", "I own the shared balers"],
          ]}
          value={side}
          onChange={setSide}
        />
      </div>
      {side === "hire" ? <HireView /> : <Owner />}
    </>
  );
}

/** The machine owner's side: keep time for yourself, hire out the rest. */
function Owner() {
  const [busy, setBusy] = useState(savedBusy);
  const [list] = useState<PickupList>(rawList);
  const waiting = list.requests.some((ask) => !ask.baled);
  const { data, error } = usePickupPlan(waiting ? pickupBody(list.date, list.requests, busy) : null);

  useEffect(() => keepBusy(busy), [busy]);
  const bookings = data?.bookings ?? [];
  const late = (data?.left ?? []).filter((load) => load.reason === LATE);
  const kept = (baler: number, block: number) => busy.some(([a, b]) => a === baler && b === block);
  const toggle = (baler: number, block: number) =>
    setBusy((old): Busy => (kept(baler, block) ? old.filter(([a, b]) => a !== baler || b !== block) : [...old, [baler, block]]));
  const fields = (baler: number, block: number) => bookings.filter((b) => b.baler === baler && b.blocks.includes(block)).map((b) => b.field);
  const hired = BALERS.flatMap((baler) => BLOCKS.filter((block) => fields(baler, block).length > 0)).length;

  const blocks = BALERS.map((baler) => BLOCKS.map((block) => (kept(baler, block) ? "own" : fields(baler, block).length ? "booked" : "free") as "own" | "booked" | "free"));
  const tally = (day: string[], state: string) => day.filter((one) => one === state).length;

  return (
    <>
      <Hero title="The baler owner's day" intro={<p>
        Press a block to keep the baler for your own fields, and press again to release it. Farmers' baling is booked only into free
        blocks, and their pickups move to match.
      </p>}>
        <SceneRow
          of="balers"
          shape={String(BALERS.length)}
          live={{ blocks }}
          stands={BALERS.map((baler, n) => ({
            key: String(baler),
            name: `Baler ${baler}`,
            big: tally(blocks[n], "booked") ? `INR ${(tally(blocks[n], "booked") * INR_PER_BLOCK).toLocaleString("en-IN")}` : "No hire yet",
            lines: [`${tally(blocks[n], "booked")} hired, ${tally(blocks[n], "own")} for your own use, ${tally(blocks[n], "free")} free`],
          }))}
        />
        <p className="key">The four spots before each baler are its blocks: a bale is a hired block, a flag is one you keep.</p>
      </Hero>
      <Part title="Your calendar">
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
            No farmer has asked for baling yet. On <a href="#request">Request a pickup</a>, choose "Cut, but not baled".
          </p>
        ) : error ? (
          <p role="alert">Could not book the balers. {error}.</p>
        ) : !data ? (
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
        These are the two shared balers that serve pickup requests, hired at an invented INR {INR_PER_BLOCK.toLocaleString("en-IN")} a block. Travel and baling both use the
        baler's time. Kept blocks are saved in this browser only.
      </p>
      </Part>
    </>
  );
}

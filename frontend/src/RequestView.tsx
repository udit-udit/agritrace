import { type CSSProperties, useMemo, useState } from "react";
import { type CropField, type Crops, shortDate, type Stage, STAGES, useApi } from "./api";
import { savedBusy } from "./balers";
import { baleKey, tonnesPerBale } from "./Compare";
import CropMap from "./CropMap";
import { busiest } from "./CropView";
import Offers, { OFFER_NAMES, type OfferKey } from "./Offers";
import { Hero, Part, Switch } from "./Page";
import { ACRES_PER_HA, BLOCKS, loadsFor, PARTS_OF_DAY, type PickupAsk, pickupBody, usePickupPlan, when } from "./pickups";
import { keepList, type PickupList, savedList } from "./savedList";
import { Scene } from "./Scene";
import TruckIcon from "./TruckIcon";
import { Area, Coordinates } from "./Where";

export const ASKED_FIELD = "agritrace-field"; // the crop map leaves the field here for this page
const STEPS = ["Your field", "The straw", "Pickup time", "Selling"];
const CLEAR_BY: [number, string][] = [
  [2, "In 2 days"],
  [4, "In 4 days"],
  [7, "In a week"],
  [14, "No hurry"],
];
const canAsk = (stage: Stage) => stage === "maturing" || stage === "harvested";
const acres = (hectares: number) => `${(hectares * ACRES_PER_HA).toFixed(1)} acres`;

/** The corner average, near enough to find the closest field. */
const middle = ({ outline }: CropField) => {
  const sum = outline.reduce(([a, b], [lat, lon]) => [a + lat, b + lon], [0, 0]);
  return [sum[0] / outline.length, sum[1] / outline.length];
};

export default function RequestView() {
  const { data, error } = useApi<Crops>("/api/crops");
  if (error) return <p role="alert">Could not load the fields. {error}.</p>;
  if (!data) return <p role="status">Loading the fields…</p>;
  return <Ask crops={data} />;
}

function Ask({ crops }: { crops: Crops }) {
  const limits = crops.pickup_limits;
  const [list, setListState] = useState<PickupList>(() => savedList(crops));
  const setList = (next: PickupList) => {
    setListState(next);
    keepList(next);
  };
  // All requests belong to one satellite image: the one already in use, or the busiest of the season.
  const [image] = useState(() => {
    const at = crops.images.findIndex((shot) => shot.date === list.date);
    return list.requests.length && at >= 0 ? at : busiest(crops);
  });
  const { date } = crops.images[image];
  const find = (id: string) => crops.fields.find((field) => field.id === id);

  const [chosen, setChosen] = useState(() => {
    const id = sessionStorage.getItem(ASKED_FIELD) ?? "";
    sessionStorage.removeItem(ASKED_FIELD);
    return find(id) ? id : "";
  });
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState(chosen ? 1 : 0);
  const [far, setFar] = useState("");
  const [size, setSize] = useState<number | null>(null); // hectares, once the farmer has changed it
  const [ready, setReady] = useState<"baled" | "cut" | "standing" | null>(null);
  const [first, setFirst] = useState(1);
  const [last, setLast] = useState(4);
  const [clearBy, setClearBy] = useState(7);
  const [offer, setOffer] = useState<OfferKey | null>(null);

  const field = find(chosen);
  const stage = field?.stages[image];
  const asked = list.requests.some((ask) => ask.field === chosen);
  const hectares = size ?? field?.hectares ?? 0;
  const tonnes = (hectares * limits.loaded_kg_per_ha) / 1000;
  const loads = field ? loadsFor(hectares, limits) : 0;
  const room = limits.max_loads - list.requests.reduce((sum, ask) => sum + loadsFor(ask.hectares, limits), 0);
  const done = [!!field && canAsk(stage!) && !asked && loads <= room, ready === "baled" || ready === "cut", true, offer !== null];
  const most = Math.max(1, tonnes);

  const pick = (id: string) => {
    setChosen(id);
    setSize(null);
    setOffer(null);
    setFar("");
  };
  const near = (lat: number, lon: number) => {
    const away = (one: CropField) => {
      const [a, b] = middle(one);
      return Math.hypot(a - lat, (b - lon) * Math.cos((lat * Math.PI) / 180)) * 111; // km
    };
    const best = crops.fields.reduce((a, b) => (away(b) < away(a) ? b : a));
    if (away(best) > 1) return setFar("That place is outside the 5 km square our satellite images cover. Choose a field on the map instead");
    pick(best.id);
    setFocus((n) => n + 1);
  };
  const time = (block: number) => {
    if (block < first) setFirst(block);
    else if (block > last) setLast(block);
    else if (first === last) return;
    else if (block === first) setFirst(first + 1);
    else if (block === last) setLast(last - 1);
    else setLast(block);
  };
  const send = () => {
    const ask: PickupAsk = {
      field: chosen,
      confirmed: true, // said in step 2
      first_block: first,
      last_block: last,
      hectares: Math.round(hectares * 100) / 100,
      offer: offer!,
      clear_by: clearBy,
      baled: ready === "baled",
    };
    setList({ date, requests: [...(list.date === date ? list.requests : []), ask] });
    setStep(0);
    setChosen("");
    setSize(null);
    setReady(null);
    setOffer(null);
    setTimeout(() => document.querySelector("[data-part=asked]")?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const said = [
    field ? `Field ${field.id}, ${acres(hectares)}` : "Not chosen yet",
    ready === "baled" ? "Baled and ready" : ready === "cut" ? "Cut, needs a baler" : ready === "standing" ? "Not cut yet" : "Not said yet",
    when(first, last),
    offer ? OFFER_NAMES[offer] : "Not chosen yet",
  ];

  return (
    <div className="request">
      <Hero title="Get your straw picked up" intro={<p>Four short steps. We find the truck and the buyer, and tell you when they come. This is a practice request: nothing is booked or paid.</p>}>
        <ol className="road" style={{ "--at": step / (STEPS.length - 1) } as CSSProperties}>
          <li className="driver" aria-hidden="true">
            <TruckIcon colour="#e8b56a" loaded={step > 1} />
          </li>
          {STEPS.map((name, n) => (
            <li key={name}>
              <button type="button" aria-current={n === step ? "step" : undefined} disabled={n > step && !done.slice(0, n).every(Boolean)} onClick={() => setStep(n)}>
                <span>{n < step && done[n] ? "✓" : n + 1}</span>
                {name}
              </button>
            </li>
          ))}
        </ol>
      </Hero>

      <div className="steps">
        <div className="part step" key={step}>
          {step === 0 && (
            <>
              <h2>Which field is yours?</h2>
              <p>Press your field on the map. Orange and pink fields can ask for a pickup.</p>
              <Coordinates label="Or find it by coordinates" action="Find my field" onPlace={near} />
              {far && <p role="alert">{far}.</p>}
              <CropMap crops={crops} image={image} only={null} colours chosen={chosen} focus={focus} onChoose={pick} />
              {field && (
                <p role={done[0] ? undefined : "alert"} className="result" aria-live="polite">
                  {asked
                    ? `Field ${field.id} has already asked for a pickup.`
                    : !canAsk(stage!)
                      ? `Field ${field.id} looks ${STAGES[stage!].name.toLowerCase()} from space, so it cannot ask yet.`
                      : loads > room
                        ? `Field ${field.id} needs ${loads} truck loads and only ${room} are free today.`
                        : `Field ${field.id}: ${acres(field.hectares)}, about ${tonnes.toFixed(1)} t of straw.`}
                </p>
              )}
            </>
          )}
          {step === 1 && field && (
            <>
              <h2>Is the straw ready?</h2>
              <div className="choices">
                <button type="button" className="choice" aria-pressed={ready === "baled"} onClick={() => setReady("baled")}>
                  <i className="bale big" aria-hidden="true" />
                  <span className="name">Yes, it is baled</span>
                  <small>The field is cut and the bales are waiting</small>
                </button>
                <button type="button" className="choice" aria-pressed={ready === "cut"} onClick={() => setReady("cut")}>
                  <i className="loose" aria-hidden="true" />
                  <span className="name">Cut, but not baled</span>
                  <small>We book one of two shared balers before the truck</small>
                </button>
                <button type="button" className="choice" aria-pressed={ready === "standing"} onClick={() => setReady("standing")}>
                  <i className="crop" aria-hidden="true" />
                  <span className="name">Not cut yet</span>
                  <small>The crop is still standing</small>
                </button>
              </div>
              {ready === "standing" && <p role="alert">Come back once the field is cut. A truck can only be sent for straw that is on the ground.</p>}
              <h3>How big is the field?</h3>
              <Area hectares={hectares} onChange={setSize} min={field.hectares * limits.area_share[0] + 0.005} max={field.hectares * limits.area_share[1] - 0.005} />
              <p className="note">From space it looks like {acres(field.hectares)}. Change it if you know better.</p>
            </>
          )}
          {step === 2 && (
            <>
              <h2>When can a truck come?</h2>
              <p>Press the times that suit you. More time makes it easier to find a truck.</p>
              <div className="times">
                {BLOCKS.map((block) => (
                  <button type="button" key={block} className="time" aria-pressed={block >= first && block <= last} onClick={() => time(block)}>
                    <i style={{ "--sun": (block - 0.5) / 4 } as CSSProperties} aria-hidden="true" />
                    <b>{PARTS_OF_DAY[block]}</b>
                    <small>{when(block)}</small>
                  </button>
                ))}
              </div>
              <h3>When must the field be empty?</h3>
              <Switch
                label="When must the field be empty"
                options={CLEAR_BY}
                value={clearBy}
                onChange={(days) => {
                  setClearBy(days);
                  setOffer(null); // the old choice may now be too slow, so ask again
                }}
              />
            </>
          )}
          {step === 3 && (
            <>
              <h2>How do you want to sell it?</h2>
              <Offers hectares={hectares} clearBy={clearBy} chosen={offer} onChoose={setOffer} />
            </>
          )}
          <p className="go">
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            {step < 3 ? (
              <button type="button" className="main" disabled={!done[step]} onClick={() => setStep(step + 1)}>
                Next: {STEPS[step + 1].toLowerCase()}
              </button>
            ) : (
              <button type="button" className="main" disabled={!done.every(Boolean)} onClick={send}>
                Send my request
              </button>
            )}
          </p>
        </div>

        <aside className="so-far" aria-label="Your request so far">
          <Scene of="fields" shape={field ? `${field.id} ${Math.round(tonnes)}` : "none"} live={{ bales: [field ? tonnes / tonnesPerBale(most) : 0] }} />
          {field && <p className="key">{baleKey(tonnesPerBale(most)).replace(" left behind", "")}</p>}
          <dl>
            {STEPS.map((name, n) => (
              <div key={name} className={n > step ? "later" : ""}>
                <dt>{name}</dt>
                <dd>{said[n]}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>

      {list.requests.length > 0 && <Asked list={list} onRemove={(id) => setList({ ...list, requests: list.requests.filter((ask) => ask.field !== id) })} />}
      <p className="note below">
        Fields come from the real satellite image of {shortDate(date)}. Trucks, buyers and prices are invented. Your requests stay in this browser.
      </p>
    </div>
  );
}

/** What happens to each request, in the farmer's words. */
function Asked({ list, onRemove }: { list: PickupList; onRemove: (field: string) => void }) {
  const busy = useMemo(savedBusy, []); // blocks the baler owner keeps
  const { data, error } = usePickupPlan(pickupBody(list.date, list.requests, busy));
  const of = (lot: string, field: string) => lot === field || lot.startsWith(`${field}-`);
  return (
    <Part name="asked" title="Your requests">
      {error ? (
        <p role="alert">{error}.</p>
      ) : !data ? (
        <p role="status">Finding trucks and buyers…</p>
      ) : (
        <div className="tickets" aria-live="polite">
          {list.requests.map((ask) => {
            const trips = data.plan.trips.filter((trip) => of(trip.lot, ask.field));
            const local = data.local.filter((load) => of(load.lot, ask.field));
            const left = data.left.filter((load) => of(load.lot, ask.field));
            const held = [...trips, ...local].some((load) => load.held);
            const booking = data.bookings.find((one) => one.field === ask.field);
            return (
              <article key={ask.field} className="ticket">
                <h3>
                  Field {ask.field} <small>{acres(ask.hectares)}, {OFFER_NAMES[ask.offer].toLowerCase()}</small>
                </h3>
                <p className="result">
                  {left.length === 0 ? (held ? "Truck found, after an inspection" : "Truck found") : trips.length + local.length ? "Truck found for part of it" : "No truck found yet"}
                </p>
                <ul>
                  {booking && booking.blocks.length > 0 && (
                    <li>
                      Baler {booking.baler} works on your field, {when(booking.blocks[0], booking.blocks.at(-1)!)}
                    </li>
                  )}
                  {trips.map((trip) => (
                    <li key={trip.lot}>
                      <TruckIcon colour="#1d5c4d" />
                      <span>
                        <b>{when(trip.block)}</b>: truck {trip.truck} takes {trip.tonnes.toFixed(1)} t to the{" "}
                        {data.day.buyers.find((buyer) => buyer.id === trip.buyer)!.name.replace(" (simulated)", "").toLowerCase()}
                      </span>
                    </li>
                  ))}
                  {local.length > 0 && <li>A local buyer comes with their own transport for {local.reduce((sum, load) => sum + load.tonnes, 0).toFixed(1)} t</li>}
                  {left.map((load) => (
                    <li key={load.lot} className="short">
                      {load.tonnes.toFixed(1)} t cannot go: {load.reason}
                    </li>
                  ))}
                  {held && <li>It is a large order, so an inspector checks it before the trucks leave</li>}
                </ul>
                <button type="button" onClick={() => onRemove(ask.field)} aria-label={`Cancel the request for field ${ask.field}`}>
                  Cancel
                </button>
              </article>
            );
          })}
        </div>
      )}
      <p className="note">
        The dispatcher sees the same requests, with inspections and the drivers' trip sheet, on the <a href="#crops">Crop map</a>.
      </p>
    </Part>
  );
}

import { useEffect, useState } from "react";
import { type Day, lotName, shortDate, useApi } from "./api";
import { tonnesPerBale } from "./Compare";
import { Hero, Part, Switch } from "./Page";
import { post, useKept, usePost, when } from "./pickups";
import Shelter from "./Shelter";
import { SceneRow } from "./Scene";

type DayPart = { part: number; chance_pct: number; mm: number; wet: boolean };
type Weather = { date: string; chance_pct: number; mm: number; wet: boolean; parts: DayPart[] };
type Forecast = { days: Weather[] | null; limits: { chance_pct: number; mm: number }; source: string };
type Hit = {
  outside_t: number;
  bales: number;
  loads: { lot: string; village: string; tonnes: number; block: number | null }[];
  trips: { lot: string; truck: string; block: number; tonnes: number }[];
  trips_t: number;
  trucks: string[];
  at_risk_inr: number;
};
type Effect = { bale_kg: number; loads: number; trips: number; days: Hit[] };
type Order = { name: string; kind: "store" | "cover"; tonnes: number; start: string; days: number };
type Storage = {
  orders: { move_inr: number; keep_inr: number; total_inr: number; trucks: number; problem: string | null }[];
  room_t: number;
  used_t: Record<string, number>;
  prices: { move_per_t: number; keep_per_t_day: number; cover_per_t: number };
  sale_per_t: number;
};

const rupees = (n: number) => `INR ${n.toLocaleString("en-IN")}`;
const weekday = (date: string, long = false) => new Date(`${date}T00:00`).toLocaleDateString("en-IN", { weekday: long ? "long" : "short" });
const partName = (part: number) => (part === 0 ? "Night before" : part === 5 ? "Evening" : when(part));
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const later = (date: string, days: number) => {
  const next = new Date(`${date}T12:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};
const sky = (day: Weather) => (day.wet ? (day.mm >= 10 ? "storm" : "rain") : day.chance_pct >= 20 ? "cloud" : "sun");

/** The weather service can refuse a shared server, so then the visitor's browser asks it, and Python still reads the answer. */
async function askDirectly({ source }: Forecast): Promise<Weather[] | null> {
  try {
    const reply = await fetch(source, { signal: AbortSignal.timeout(8000) });
    if (!reply.ok) return null;
    const days = await post<Weather[]>("/api/forecast/read", await reply.text());
    return days.length ? days : null;
  } catch {
    return null;
  }
}

// An invented week for showing the page when the real one is dry: chance and mm in the six parts of each day.
const EXAMPLE: [number, number][][] = [
  [[0, 0], [0, 0], [0, 0], [5, 0], [5, 0], [10, 0]],
  [[10, 0], [15, 0], [25, 0.1], [35, 0.3], [40, 0.4], [40, 0.4]],
  [[40, 0.3], [45, 0.4], [60, 1.2], [75, 3.1], [70, 2.4], [55, 1]],
  [[80, 5.5], [90, 7.2], [95, 8.4], [85, 5], [70, 2.2], [60, 1.4]],
  [[45, 0.4], [30, 0.2], [20, 0], [15, 0], [10, 0], [10, 0]],
  [[5, 0], [5, 0], [5, 0], [20, 0.1], [65, 2.8], [70, 3.5]],
  [[10, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
];
const exampleWeek = (start: string, limits: Forecast["limits"]): Weather[] =>
  EXAMPLE.map((day, n) => {
    const parts = day.map(([chance_pct, mm], part) => ({ part, chance_pct, mm, wet: chance_pct >= limits.chance_pct && mm >= limits.mm }));
    return {
      date: later(start, n),
      chance_pct: Math.max(...parts.map((part) => part.chance_pct)),
      mm: Math.round(10 * parts.reduce((sum, part) => sum + part.mm, 0)) / 10,
      wet: parts.some((part) => part.wet),
      parts,
    };
  });

export default function RainView({ dayId, day }: { dayId: string; day: Day }) {
  const { data: served, error } = useApi<Forecast>("/api/forecast");
  const [real, setReal] = useState<Weather[] | null | undefined>(undefined); // undefined while asking
  useEffect(() => {
    if (!served) return;
    if (served.days) return setReal(served.days);
    let left = false;
    askDirectly(served).then((days) => !left && setReal(days));
    return () => {
      left = true;
    };
  }, [served]);
  const [source, setSource] = useState<"real" | "example">("real");
  if (error) return <p role="alert">Could not load the forecast. {error}.</p>;
  if (!served || real === undefined) return <p role="status">Asking for the forecast…</p>;
  const today = real?.[0].date ?? new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const shown = real === null ? "example" : source;
  return (
    <Week
      key={shown}
      dayId={dayId}
      day={day}
      week={shown === "real" ? real! : exampleWeek(today, served.limits)}
      limits={served.limits}
      example={shown === "example"}
      failed={real === null}
      onSource={setSource}
    />
  );
}

type WeekProps = {
  dayId: string;
  day: Day;
  week: Weather[];
  limits: Forecast["limits"];
  example: boolean;
  failed: boolean;
  onSource: (source: "real" | "example") => void;
};

function Week({ dayId, day, week, limits, example, failed, onSource }: WeekProps) {
  // Today can no longer be changed much, so start on the next wet day, or tomorrow.
  const [at, setAt] = useState(() => {
    const next = week.findIndex((one, n) => n > 0 && one.wet);
    return next > 0 ? next : Math.min(1, week.length - 1);
  });
  const { data: effect, error } = usePost<Effect>(
    `/api/days/${dayId}/rain`,
    JSON.stringify({ days: week.map((one) => one.parts.filter((part) => part.wet).map((part) => part.part)) }),
  );
  const [orders, setOrders] = useKept<Order[]>(
    "agritrace-storage",
    [],
    (kept) => Array.isArray(kept) && kept.every((one) => one?.name && one.tonnes > 0 && one.start && one.days > 0 && (one.kind === "store" || one.kind === "cover")),
  );

  const name = (n: number, long = false) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : weekday(week[n].date, long));
  const wet = week.map((one, n) => (one.wet ? n : -1)).filter((n) => n >= 0);
  const ahead = wet.filter((n) => n > 0);
  const listed = ahead.map((n) => name(n, true).replace("Tomorrow", "tomorrow"));
  const title = ahead.length
    ? `Rain is expected ${ahead[0] === 1 ? "" : "on "}${listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}` : listed[0]}`
    : `${wet.length ? "Rain today, then" : "A dry week:"} ${plural(week.length - 1, "dry day")} to collect straw`;

  const most = Math.max(0, ...(effect?.days ?? []).map((hit) => hit.outside_t));
  const each = tonnesPerBale(most * 1.6);
  const bales = week.map((_, n) => (effect?.days[n].outside_t ?? 0) / each);
  const roofs = week.map((one) => orders.some((order) => order.start <= one.date && one.date < later(order.start, order.days)));
  const weather = week.map(sky);
  const chosen = week[at];
  const hit = effect?.days[at];
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const highest = Math.max(4, ...week.flatMap((one) => one.parts.map((part) => part.mm)));

  return (
    <>
      <Hero
        title={title}
        intro={
          <p>
            {example ? (
              <>
                <b>An invented rainy week</b>, to show what the page does.{failed && " The weather service did not answer just now."}
              </>
            ) : (
              <>
                Real 7-day forecast for the Sangrur area by{" "}
                <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                  Open-Meteo
                </a>{" "}
                (CC BY 4.0).
              </>
            )}{" "}
            Press a day to see what its rain would do to that day's pickups.
          </p>
        }
      >
        {!failed && (
          <div className="hero-tools">
            <Switch<"real" | "example">
              label="Which week"
              options={[
                ["real", "Real forecast"],
                ["example", "Example rainy week"],
              ]}
              value={example ? "example" : "real"}
              onChange={onSource}
            />
          </div>
        )}
        <SceneRow
          of="sky"
          shape={[...weather, ...bales.map((n) => n.toFixed(2)), ...roofs].join()}
          live={{ weather, bales, roofs }}
          stands={week.map((one, n) => ({
            key: one.date,
            name: name(n),
            big: one.mm >= 0.1 ? `${one.mm} mm` : "Dry",
            lines: [
              `${shortDate(one.date)}, ${one.chance_pct}% chance`,
              one.wet ? (effect ? `${effect.days[n].outside_t.toFixed(1)} t of straw at risk` : "working it out") : "work as planned",
            ],
            pressed: n === at,
            onPress: () => setAt(n),
          }))}
        />
        <p className="key">
          {most > 0 ? `One bale is ${each} ${each === 1 ? "tonne" : "tonnes"} of straw the rain would find outside.` : "Empty fields: no straw is at risk from rain."}
          {roofs.some(Boolean) && " A barn means you have ordered storage for that day."}
        </p>
      </Hero>

      {error && <p role="alert">Could not work out the effect of the rain. {error}.</p>}

      <Part name="day" title={`${at < 2 ? name(at) : name(at, true)}, ${shortDate(chosen.date)}: hour by hour`}>
        <p className="result">
          {!chosen.wet
            ? "Trucks and bales are fine on this day."
            : !hit
              ? "Working out the effect…"
              : hit.outside_t === 0
                ? "It will rain, but every load is collected before it starts."
                : `Rain could soak ${hit.outside_t.toFixed(1)} t, about ${hit.bales} bales, and hold up ${plural(hit.trips.length, "truck trip")}.`}
        </p>
        <div className="scroll">
          <ol className="hours">
            {chosen.parts.map((part) => {
              const trips = hit?.trips.filter((trip) => trip.block === part.part) ?? [];
              return (
                <li key={part.part} className={part.wet ? "wet" : ""}>
                  <div className="tube" aria-hidden="true">
                    <i style={{ transform: `scaleY(${Math.min(1, part.mm / highest)})` }} />
                  </div>
                  <b>{part.mm} mm</b>
                  <span>{part.chance_pct}% chance</span>
                  <small>{partName(part.part)}</small>
                  {trips.length > 0 && <small className="short">{trips.map((trip) => trip.truck).join(", ")} held up</small>}
                </li>
              );
            })}
          </ol>
        </div>
        {hit && hit.outside_t > 0 && (
          <div className="two">
            <div>
              <h3>Straw that would get wet</h3>
              <ul className="feeds">
                {hit.loads.map((load) => (
                  <li key={load.lot}>
                    <i className="bale" aria-hidden="true" />
                    <span>
                      <b>
                        {lotName(lots.get(load.lot)!)}, {load.tonnes} t
                      </b>
                      <small>{load.block ? `its truck was due ${when(load.block)}` : "no truck is planned for it"}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>What it could cost</h3>
              <ul className="facts tall">
                <li>
                  <b>{rupees(hit.at_risk_inr)}</b> of straw at the sale price
                </li>
                <li>
                  <b>{(100 * hit.outside_t / day.lots.reduce((sum, lot) => sum + lot.tonnes, 0)).toFixed(0)}%</b> of the day's straw
                </li>
                <li>
                  <b>{hit.trips_t.toFixed(1)} t</b> of deliveries held up, on {hit.trucks.length ? hit.trucks.join(", ") : "no truck"}
                </li>
                <li>
                  <b>{((chosen.chance_pct / 100) * hit.outside_t).toFixed(1)} t</b> wet on average, at a {chosen.chance_pct}% chance
                </li>
              </ul>
            </div>
          </div>
        )}
      </Part>

      <Orders key={chosen.date} day={day} week={week} at={at} hit={hit} name={(n) => name(n)} orders={orders} onOrders={setOrders} />

      <Part name="week" title="The whole week at a glance">
        <div className="scroll">
          <table className="versus">
            <thead>
              <tr>
                <th>Day</th>
                <th>Rain</th>
                <th>Chance</th>
                <th>Straw at risk</th>
                <th>Bales</th>
                <th>Trips held up</th>
                <th>Worth</th>
              </tr>
            </thead>
            <tbody>
              {week.map((one, n) => {
                const row = effect?.days[n];
                return (
                  <tr key={one.date}>
                    <th>
                      {name(n)}, {shortDate(one.date)}
                    </th>
                    <td>{one.mm} mm</td>
                    <td>{one.chance_pct}%</td>
                    <td className={row?.outside_t ? "ours" : ""}>{row?.outside_t ? `${row.outside_t.toFixed(1)} t` : "-"}</td>
                    <td>{row?.bales || "-"}</td>
                    <td>{row?.trips.length ? `${row.trips.length} of ${effect!.trips}` : "-"}</td>
                    <td>{row?.at_risk_inr ? rupees(row.at_risk_inr) : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="note">
          Each day is assumed to have the same work as the simulated day chosen at the top. We call part of a day wet from a {limits.chance_pct}% chance and {limits.mm} mm.
          Bales still in the field when the first rain comes count as at risk, and trucks stop only while it is wet. A bale is taken as {effect?.bale_kg ?? 300} kg.
          The forecast is for the area, not one field, and gets less sure further ahead.
        </p>
      </Part>

      {wet.length > 0 && day.yard && <Shelter dayId={dayId} />}
    </>
  );
}

type OrdersProps = { day: Day; week: Weather[]; at: number; hit?: Hit; name: (n: number) => string; orders: Order[]; onOrders: (orders: Order[]) => void };

/** The farmer's order for a dry place. The server gives the price and says whether it fits. */
function Orders({ day, week, at, hit, name, orders, onOrders }: OrdersProps) {
  // Until the rain has passed: the wet days in a row from the chosen one, and one to dry out.
  const spell = week.slice(at).findIndex((one) => !one.wet);
  const [load, setLoad] = useState("");
  const picked = load || hit?.loads.find((one) => !orders.some((order) => order.name === lotName(day.lots.find((lot) => lot.id === one.lot)!)))?.lot || "own";
  const lot = day.lots.find((one) => one.id === picked);
  const [own, setOwn] = useState("3");
  const [kind, setKind] = useState<Order["kind"]>("store");
  const [start, setStart] = useState(week[at].date);
  const [days, setDays] = useState(Math.max(1, (spell < 0 ? week.length - at : spell) + 1));
  const tonnes = lot?.tonnes ?? Number(own);
  const fine = tonnes > 0 && tonnes <= 30;
  const draft: Order = { name: lot ? lotName(lot) : "Your own straw", kind, tonnes, start, days };
  const current = orders.filter((one) => later(one.start, one.days) > week[0].date);
  const ask = (list: Order[]) => JSON.stringify({ orders: list.map(({ kind, tonnes, start, days }) => ({ kind, tonnes, start, days })) });
  const { data, error } = usePost<Storage>("/api/storage", ask(fine ? [...current, draft, { ...draft, kind: kind === "store" ? "cover" : "store" }] : current));
  const quote = fine && data ? data.orders[current.length] : undefined;
  const other = fine && data ? data.orders[current.length + 1] : undefined;
  const { data: taken } = usePost<Storage>("/api/storage", ask(current));
  const price = { [kind]: quote, [kind === "store" ? "cover" : "store"]: other } as Record<Order["kind"], Storage["orders"][number] | undefined>;

  return (
    <Part name="storage" title="Order a dry place for your straw">
      <div className="steps">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!quote || quote.problem) return;
            onOrders([...current, draft]);
            setLoad("");
          }}
        >
          <div className="controls">
            <label>
              Whose straw
              <select value={picked} onChange={(event) => setLoad(event.target.value)}>
                {day.lots.map((one) => (
                  <option key={one.id} value={one.id}>
                    {lotName(one)}, {one.tonnes} t
                  </option>
                ))}
                <option value="own">My own straw</option>
              </select>
            </label>
            {!lot && (
              <label>
                Tonnes
                <input type="number" required min={0.1} max={30} step="any" value={own} onChange={(event) => setOwn(event.target.value)} />
              </label>
            )}
            <label>
              From
              <select value={start} onChange={(event) => setStart(event.target.value)}>
                {week.map((one, n) => (
                  <option key={one.date} value={one.date}>
                    {name(n)}, {shortDate(one.date)}
                    {one.wet ? " (rain)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              For
              <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                {Array.from({ length: 14 }, (_, n) => (
                  <option key={n} value={n + 1}>
                    {plural(n + 1, "day")}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="choices">
            <button type="button" className="choice" aria-pressed={kind === "store"} onClick={() => setKind("store")}>
              <i className="barn" aria-hidden="true" />
              <span className="name">Covered store</span>
              <b>{price.store ? rupees(price.store.total_inr) : "…"}</b>
              <small>{price.store ? `Fetched in ${plural(price.store.trucks, "truck load")}, kept dry for ${plural(days, "day")}` : ""}</small>
              {price.store?.problem && <small className="short">Not possible: {price.store.problem}</small>}
            </button>
            <button type="button" className="choice" aria-pressed={kind === "cover"} onClick={() => setKind("cover")}>
              <i className="sheet" aria-hidden="true" />
              <span className="name">Cover sheets</span>
              <b>{price.cover ? rupees(price.cover.total_inr) : "…"}</b>
              <small>The bales stay in your field under a sheet, raised off the ground</small>
            </button>
          </div>
          {error && <p role="alert">Could not price the order. {error}.</p>}
          {quote && data && !quote.problem && (
            <p>
              Your {tonnes} t would sell for <b>{rupees(Math.round(tonnes * data.sale_per_t))}</b>. Keeping it dry costs <b>{rupees(quote.total_inr)}</b>
              {kind === "store" && ` (${rupees(quote.move_inr)} to fetch it, ${rupees(quote.keep_inr)} to store it)`}.
            </p>
          )}
          <p className="go">
            <button className="main" disabled={!quote || !!quote.problem}>
              Place the order
            </button>
          </p>
        </form>
        <aside className="so-far light">
          <h3>Room in the store</h3>
          <ul className="room">
            {week.map((one, n) => {
              const used = taken?.used_t[one.date] ?? 0;
              return (
                <li key={one.date}>
                  <span>{name(n)}</span>
                  <div className="bar" aria-hidden="true">
                    <i className="ours" style={{ width: `${(100 * used) / (taken?.room_t ?? 30)}%` }} />
                  </div>
                  <b>{((taken?.room_t ?? 30) - used).toFixed(1)} t free</b>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
      {current.length > 0 && (
        <>
          <h3>Your orders</h3>
          <ul className="missed" aria-live="polite">
            {current.map((one, n) => (
              <li key={n}>
                <span>
                  <b>
                    {one.name}, {one.tonnes} t
                  </b>{" "}
                  {one.kind === "store" ? "in the covered store" : "under cover sheets"} from {shortDate(one.start)} for {plural(one.days, "day")}
                  {taken?.orders[n] && `: ${rupees(taken.orders[n].total_inr)}`}
                  {taken?.orders[n]?.problem && `. Not possible: ${taken.orders[n].problem}`}
                </span>{" "}
                <button type="button" onClick={() => onOrders(current.filter((_, k) => k !== n))}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="note">Practice orders: the store, its prices and the sheets are invented, nothing is booked, and orders stay in this browser.</p>
    </Part>
  );
}

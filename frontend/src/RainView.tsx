import { useEffect, useState } from "react";
import { shortDate, useApi } from "./api";
import { baleKey, tonnesPerBale } from "./Compare";
import { Hero, Part } from "./Page";
import { Scene, SceneRow } from "./Scene";

type Forecast = {
  days: Day[] | null;
  limits: { chance_pct: number; mm: number };
  source: string;
};
type Day = { date: string; chance_pct: number; mm: number; wet: boolean };
type Outside = { lot: string; village: string; tonnes: number };
type Row = {
  name: string;
  under_cover_t: number;
  stored_t: number;
  travel_km: number;
  at_risk_inr: number;
  hire_inr: number;
  trips: { lot: string; truck: string; block: number; buyer: string; tonnes: number }[];
  outside: Outside[];
};

const rupees = (n: number) => `INR ${n.toLocaleString("en-IN")}`;
const total = (loads: Outside[]) => loads.reduce((sum, load) => sum + load.tonnes, 0);

/** The weather service can refuse a shared server, so then the visitor's browser asks it directly. */
async function askDirectly({ source, limits }: Forecast): Promise<Day[] | null> {
  try {
    const reply = await fetch(source, { signal: AbortSignal.timeout(8000) });
    if (!reply.ok) return null;
    const { time, precipitation_probability_max: chance, precipitation_sum: mm } = (await reply.json()).daily;
    const days = (time as string[])
      .map((date, n) => ({ date, chance_pct: chance[n], mm: mm[n], wet: chance[n] >= limits.chance_pct && mm[n] >= limits.mm }))
      .filter((day) => day.chance_pct !== null && day.mm !== null);
    return days.length ? days : null;
  } catch {
    return null;
  }
}

/** A real forecast, and what to get under cover today if it is going to rain. */
export default function RainView({ dayId }: { dayId: string }) {
  const { data: served, error } = useApi<Forecast>("/api/forecast");
  const [data, setData] = useState<Forecast | null>(null);
  useEffect(() => {
    if (!served) return;
    if (served.days) return setData(served);
    let left = false;
    askDirectly(served).then((days) => !left && setData({ ...served, days }));
    return () => {
      left = true;
    };
  }, [served]);
  const [pretend, setPretend] = useState(false);
  if (error) return <p role="alert">Could not load the forecast. {error}.</p>;
  if (!data) return <p role="status">Asking for the forecast…</p>;
  const wet = data.days?.find((day) => day.wet);
  const name = (n: number) => (n === 0 ? "today" : "tomorrow");

  const title = wet
    ? `Rain is forecast ${name(data.days!.indexOf(wet))}: get bales under cover`
    : pretend
      ? "Pretend rain: get bales under cover"
      : data.days
        ? "No rain to worry about today or tomorrow"
        : "The forecast is not available right now";

  return (
    <>
      <Hero
        title={title}
        intro={
          <>
            {data.days ? (
              <ul className="forecast">
                {data.days.map((day, n) => (
                  <li key={day.date}>
                    <i className={day.wet ? "drop" : "sun"} aria-hidden="true" />
                    <span>
                      <b>
                        {name(n)[0].toUpperCase() + name(n).slice(1)}, {shortDate(day.date)}
                      </b>
                      {day.chance_pct}% chance, {day.mm} mm
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>The weather service did not answer. You can still see the advice with the switch below.</p>
            )}
            <p>
              Real forecast for the Sangrur area by{" "}
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                Open-Meteo
              </a>{" "}
              (CC BY 4.0). We call it rain from a {data.limits.chance_pct}% chance and {data.limits.mm} mm.
            </p>
            {!wet && (
              <label className="check">
                <input type="checkbox" checked={pretend} onChange={(event) => setPretend(event.target.checked)} /> Pretend rain is forecast
              </label>
            )}
          </>
        }
      >
        {wet || pretend ? <Storm dayId={dayId} /> : <div className="calm"><Scene of="fields" shape="calm" live={{ bales: [7] }} /></div>}
      </Hero>
      {(wet || pretend) && <Advice dayId={dayId} />}
    </>
  );
}

/** The options as fields in the rain, each with the bales it leaves outside. */
function Storm({ dayId }: { dayId: string }) {
  const { data } = useApi<Row[]>(`/api/days/${dayId}/shelter`);
  if (!data) return null; // Advice says why
  const each = tonnesPerBale(Math.max(...data.map((row) => total(row.outside))));
  const bales = data.map((row) => total(row.outside) / each);
  return (
    <>
      <SceneRow
        of="storm"
        shape={bales.join()}
        live={{ bales }}
        stands={data.map((row, n) => ({
          key: row.name,
          name: n === 0 ? "Do nothing" : row.name,
          big: `${total(row.outside).toFixed(1)} t`,
          lines: ["left in the rain", row.hire_inr ? `${rupees(row.hire_inr)} of truck hire` : "no truck to hire"],
        }))}
      />
      <p className="key">{baleKey(each)}</p>
    </>
  );
}

/** The same rainy day twice: today's plan left alone, and with the best option. */
function Compare({ nothing, advice }: { nothing: Row; advice: Row }) {
  const saved = total(nothing.outside) - total(advice.outside);
  const lines: [string, (row: Row) => string][] = [
    ["Bales left in the rain", (row) => `${total(row.outside).toFixed(1)} t`],
    ["Fields with bales outside", (row) => `${row.outside.length}`],
    ["Straw sold or under cover", (row) => `${row.under_cover_t.toFixed(1)} t`],
    ["Straw at risk, at sale price", (row) => rupees(row.at_risk_inr)],
    ["Extra truck hire", (row) => rupees(row.hire_inr)],
    ["Driving", (row) => `${row.travel_km} km`],
  ];
  return (
    <>
      <p>
        Acting keeps <b>{saved.toFixed(1)} t</b> more straw out of the rain, worth about{" "}
        <b>{rupees(nothing.at_risk_inr - advice.at_risk_inr)}</b>
        {advice.hire_inr > 0 ? ` for ${rupees(advice.hire_inr)} of truck hire` : " with no truck to hire"}.
      </p>
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th></th>
              <th>If we do nothing</th>
              <th>If we act</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([name, value]) => (
              <tr key={name}>
                <th>{name}</th>
                <td>{value(nothing)}</td>
                <td className="ours">{value(advice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        "At risk" counts the whole load at an invented INR 2,400 a tonne. We do not model how much of a wet bale is really lost.
      </p>
    </>
  );
}

function Advice({ dayId }: { dayId: string }) {
  const { data, error } = useApi<Row[]>(`/api/days/${dayId}/shelter`);
  if (error) return <p role="alert" className="below">This day has no map locations, so trips to the store cannot be planned. Choose another day above.</p>;
  if (!data) return <p role="status" className="below">Planning trips to the store…</p>;
  const [today] = data;
  // The first option that leaves the least outside, so no truck is hired for nothing.
  const best = data.reduce((a, b) => (total(b.outside) < total(a.outside) - 0.001 ? b : a));
  const stored = best.trips.filter((trip) => trip.buyer === "STORE").sort((a, b) => b.tonnes - a.tonnes);

  return (
    <>
      {best !== today && (
        <Part title="What do we save by acting?">
          <Compare nothing={today} advice={best} />
        </Part>
      )}
      <Part title="How to act">
      {today.outside.length === 0 ? (
        <p>Today's plan already leaves no bales outside.</p>
      ) : (
        <>
          <p>
            Today's plan leaves <b>{total(today.outside).toFixed(1)} t</b> in the open, heaviest first:{" "}
            {today.outside.map((load) => `${load.village} ${load.lot} (${load.tonnes} t)`).join(", ")}.
          </p>
          <p>
            {best === today ? (
              "No truck or storage is free to move them."
            ) : (
              <>
                Best option: <b>{best.name.toLowerCase()}</b>. It leaves {total(best.outside).toFixed(1)} t outside.
                {stored.length === 0 && " The extra truck does it: every load goes to a plant, so the store is not needed."}
              </>
            )}
          </p>
          {stored.length > 0 && (
            <ul>
              {stored.map((trip) => (
                <li key={trip.lot}>
                  Move <b>{trip.lot}</b> ({trip.tonnes} t) to the covered store with {trip.truck} in block {trip.block}
                </li>
              ))}
            </ul>
          )}
          {best.outside.length > 0 && (
            <p role="alert">
              Cover these where they stand, raised off the ground: {best.outside.map((load) => `${load.village} ${load.lot} (${load.tonnes} t)`).join(", ")}.
            </p>
          )}
        </>
      )}
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th>Option</th>
              <th>Sold</th>
              <th>Into the store</th>
              <th>Left outside</th>
              <th>Driving</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.name}>
                <th>{row === today ? "Do nothing" : row.name}</th>
                <td>{(row.under_cover_t - row.stored_t).toFixed(1)} t</td>
                <td>{row.stored_t.toFixed(1)} t</td>
                <td className={row === best ? "ours" : ""}>{total(row.outside).toFixed(1)} t</td>
                <td>{row.travel_km} km</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Advice only. The forecast is for the area, not one field, and can be wrong. Farms, trucks and the store are invented. The store
        holds 60 t and starts with 48 t. Straw a plant can take is still sold; the store gets only the rest.
      </p>
      </Part>
    </>
  );
}

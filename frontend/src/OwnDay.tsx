import { useEffect, useMemo, useState } from "react";
import { type Comparison, type Day, useApi, TRUCK_COLOURS } from "./api";
import PlacePicker, { type Stop } from "./PlacePicker";
import { Hero, Part } from "./Page";
import { SceneRow } from "./Scene";
import ScheduleView from "./ScheduleView";

// Numbers stay as typed text until the day is sent, so a half-typed value is never changed.
type Farm = { key: string; name: string; tonnes: string; first_block: string; last_block: string; moisture_pct: string; lat: string; lon: string };
type Buyer = { key: string; name: string; capacity_t: string; minimum_t: string; max_moisture_pct: string; lat: string; lon: string };
type Truck = { key: string; capacity_t: string };
type Form = { yard: { lat: string; lon: string }; farms: Farm[]; trucks: Truck[]; buyers: Buyer[] };

const BLOCKS = ["1", "2", "3", "4"];
const MOST = { farms: 20, trucks: 5, buyers: 5 }; // the same limits as backend/app/own_day.py
const SAVED = "agritrace-own-day";
const COLUMNS = ["name", "tonnes", "first_block", "last_block", "latitude", "longitude", "moisture_pct"];
const USUAL_MOISTURE = "15"; // these two match backend/app/own_day.py
const ANY_MOISTURE = "100";
const key = () => Math.random().toString(36).slice(2);

const fromSample = (day: Day): Form => ({
  yard: { lat: String(day.yard!.lat), lon: String(day.yard!.lon) },
  farms: day.lots.map((lot) => ({
    key: key(),
    name: lot.village,
    tonnes: String(lot.tonnes),
    first_block: String(lot.first_block),
    last_block: String(lot.last_block),
    moisture_pct: String(lot.moisture_pct ?? USUAL_MOISTURE),
    lat: String(lot.place!.lat),
    lon: String(lot.place!.lon),
  })),
  trucks: day.trucks.map((truck) => ({ key: key(), capacity_t: String(truck.capacity_t) })),
  buyers: day.buyers.map((buyer) => ({
    key: key(),
    name: buyer.name,
    capacity_t: String(buyer.capacity_t),
    minimum_t: String(buyer.minimum_t),
    max_moisture_pct: String(buyer.max_moisture_pct ?? ANY_MOISTURE),
    lat: String(buyer.place!.lat),
    lon: String(buyer.place!.lon),
  })),
});

/** The day last typed in this browser, if there is a usable one. */
function saved(): Form | null {
  try {
    const form = JSON.parse(localStorage.getItem(SAVED) ?? "null");
    if (!form?.yard || ![form.farms, form.trucks, form.buyers].every(Array.isArray)) return null;
    // Days saved before moisture was added get the usual values.
    return {
      ...form,
      farms: form.farms.map((f: Farm) => ({ ...f, moisture_pct: f.moisture_pct ?? USUAL_MOISTURE })),
      buyers: form.buyers.map((b: Buyer) => ({ ...b, max_moisture_pct: b.max_moisture_pct ?? ANY_MOISTURE })),
    };
  } catch {
    return null;
  }
}

const toRequest = (form: Form) => {
  const spot = ({ lat, lon }: { lat: string; lon: string }) => ({ lat: Number(lat), lon: Number(lon) });
  return JSON.stringify({
    yard: spot(form.yard),
    farms: form.farms.map((f) => ({
      name: f.name.trim(),
      tonnes: Number(f.tonnes),
      first_block: Number(f.first_block),
      last_block: Number(f.last_block),
      moisture_pct: Number(f.moisture_pct),
      ...spot(f),
    })),
    trucks: form.trucks.map((t) => ({ capacity_t: Number(t.capacity_t) })),
    buyers: form.buyers.map((b) => ({ name: b.name.trim(), capacity_t: Number(b.capacity_t), minimum_t: Number(b.minimum_t), max_moisture_pct: Number(b.max_moisture_pct), ...spot(b) })),
  });
};

async function post<T>(path: string, body: string): Promise<T> {
  const reply = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  const json = await reply.json().catch(() => null);
  if (reply.ok) return json;
  const detail = json?.detail;
  if (typeof detail === "string") throw new Error(detail);
  if (Array.isArray(detail)) throw new Error(`${detail[0].loc.slice(1).join(" ")}: ${detail[0].msg}`);
  throw new Error(`The server answered ${reply.status}`);
}

export default function OwnDay() {
  const [kept] = useState(saved);
  const { data, error } = useApi<Comparison>("/api/days/sangrur/comparison");
  if (error && !kept) return <p role="alert">Could not load the starting example. {error}.</p>;
  if (!data && !kept) return <p role="status">Loading…</p>;
  return <DayForm start={kept ?? fromSample(data!.day)} sample={data?.day} />;
}

function DayForm({ start, sample }: { start: Form; sample?: Day }) {
  const [form, setForm] = useState(start);
  const [target, setTarget] = useState("yard");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [fileProblem, setFileProblem] = useState("");
  const [answer, setAnswer] = useState<{ body: string; plans: Comparison } | null>(null);
  const body = toRequest(form);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED, JSON.stringify(form));
    } catch {
      // Private windows may refuse. The page still works, it just forgets.
    }
  }, [form]);

  const edit = <K extends "farms" | "trucks" | "buyers">(list: K, id: string, change: Partial<Form[K][number]>) =>
    setForm((old) => ({ ...old, [list]: old[list].map((row) => (row.key === id ? { ...row, ...change } : row)) }));
  const remove = (list: "farms" | "trucks" | "buyers", id: string) => {
    if (target === id) setTarget("yard");
    setForm((old) => ({ ...old, [list]: (old[list] as { key: string }[]).filter((row) => row.key !== id) }));
  };
  const place = (lat: string, lon: string) =>
    setForm((old) =>
      target === "yard"
        ? { ...old, yard: { lat, lon } }
        : {
            ...old,
            farms: old.farms.map((f) => (f.key === target ? { ...f, lat, lon } : f)),
            buyers: old.buyers.map((b) => (b.key === target ? { ...b, lat, lon } : b)),
          },
    );
  const addFarm = () => {
    const id = key();
    setForm((old) => ({
      ...old,
      farms: [...old.farms, { key: id, name: `Farm ${old.farms.length + 1}`, tonnes: "4", first_block: "1", last_block: "4", moisture_pct: USUAL_MOISTURE, lat: "", lon: "" }],
    }));
    setTarget(id); // the next click on the map places it
  };
  const addBuyer = () => {
    const id = key();
    setForm((old) => ({
      ...old,
      buyers: [...old.buyers, { key: id, name: `Buyer ${old.buyers.length + 1}`, capacity_t: "20", minimum_t: "0", max_moisture_pct: ANY_MOISTURE, lat: "", lon: "" }],
    }));
    setTarget(id);
  };

  const stops = useMemo<Stop[]>(
    () => [
      { key: "yard", label: "Yard", kind: "yard", ...form.yard },
      ...form.farms.map((f): Stop => ({ key: f.key, label: f.name, kind: "farm", lat: f.lat, lon: f.lon })),
      ...form.buyers.map((b): Stop => ({ key: b.key, label: b.name, kind: "buyer", lat: b.lat, lon: b.lon })),
    ],
    [form],
  );

  const plan = async () => {
    setBusy(true);
    setProblem("");
    try {
      setAnswer({ body, plans: await post<Comparison>("/api/own-day/plan", body) });
    } catch (reason) {
      setProblem((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const upload = async (file: File) => {
    setFileProblem("");
    try {
      const farms = await post<Record<string, string | number>[]>("/api/own-day/farms", JSON.stringify({ text: await file.text() }));
      setForm((old) => ({
        ...old,
        farms: farms.map((f) => ({ key: key(), ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v)])) }) as Farm),
      }));
      setTarget("yard");
    } catch (reason) {
      setFileProblem((reason as Error).message);
    }
  };

  const download = () => {
    const quote = (text: string) => (/[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
    const rows = form.farms.map((f) => [quote(f.name), f.tonnes, f.first_block, f.last_block, f.lat, f.lon, f.moisture_pct].join(","));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([[COLUMNS.join(","), ...rows].join("\n") + "\n"], { type: "text/csv" }));
    link.download = "farms.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const number = (label: string, value: string, onChange: (value: string) => void, min: number, max: number) => (
    <input type="number" aria-label={label} required step="any" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value)} />
  );
  const spot = (name: string, row: { lat: string; lon: string }, change: (part: { lat?: string; lon?: string }) => void) => (
    <>
      <td>{number(`${name}, latitude`, row.lat, (lat) => change({ lat }), -90, 90)}</td>
      <td>{number(`${name}, longitude`, row.lon, (lon) => change({ lon }), -180, 180)}</td>
    </>
  );

  const largest = Math.max(...form.trucks.map((truck) => Number(truck.capacity_t) || 0), 1);
  const looks = form.trucks.map((truck, n) => ({ colour: TRUCK_COLOURS[n % TRUCK_COLOURS.length], size: 0.6 + 0.6 * Math.sqrt((Number(truck.capacity_t) || 0) / largest), loads: 1 }));

  return (
    <>
      <Hero title="Plan your own day" intro={<p>
        Enter your farms, trucks and buyers, then compare a manual schedule with the optimised one. The form starts with the Sangrur
        example, so you can change a few numbers and plan straight away.
      </p>}>
        <SceneRow
          of="trucks"
          shape={JSON.stringify(looks)}
          live={{ trucks: looks }}
          stands={form.trucks.map((truck, n) => ({ key: truck.key, name: `T${n + 1}`, big: `${truck.capacity_t || 0} t`, lines: ["a trip"] }))}
        />
        <p className="key">These are your trucks. Change one below and it changes here.</p>
      </Hero>
      <form
        className="own"
        onSubmit={(event) => {
          event.preventDefault();
          plan();
        }}
      >
        <Part title="Farms with straw to clear" side={
          <div role="group" aria-label="Farm list">
            <label className="file">
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = ""; // so the same file can be chosen again after a fix
                  if (file) upload(file);
                }}
              />
            </label>
            <button type="button" onClick={download}>
              Download CSV
            </button>
          </div>
        }>
        {fileProblem && <p role="alert">The file was not used. {fileProblem}.</p>}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Farm or village</th>
                <th>Tonnes</th>
                <th>From block</th>
                <th>To block</th>
                <th>Moisture %</th>
                <th>Latitude</th>
                <th>Longitude</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {form.farms.map((farm) => (
                <tr key={farm.key} className={farm.key === target ? "target" : ""}>
                  <td>
                    <input aria-label="Farm name" required maxLength={40} pattern=".*\S.*" value={farm.name} onChange={(e) => edit("farms", farm.key, { name: e.target.value })} />
                  </td>
                  <td>{number(`${farm.name}, tonnes`, farm.tonnes, (tonnes) => edit("farms", farm.key, { tonnes }), 0.1, 200)}</td>
                  <td>
                    <select
                      aria-label={`${farm.name}, first block`}
                      value={farm.first_block}
                      onChange={(e) =>
                        edit("farms", farm.key, {
                          first_block: e.target.value,
                          last_block: farm.last_block < e.target.value ? e.target.value : farm.last_block,
                        })
                      }
                    >
                      {BLOCKS.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select aria-label={`${farm.name}, last block`} value={farm.last_block} onChange={(e) => edit("farms", farm.key, { last_block: e.target.value })}>
                      {/* An uploaded window that ends too early stays visible, and the server explains it. */}
                      {BLOCKS.filter((b) => b >= farm.first_block || b === farm.last_block).map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </td>
                  <td>{number(`${farm.name}, moisture`, farm.moisture_pct, (moisture_pct) => edit("farms", farm.key, { moisture_pct }), 0, 80)}</td>
                  {spot(farm.name, farm, (change) => edit("farms", farm.key, change))}
                  <td>
                    <button type="button" aria-label={`Remove ${farm.name}`} disabled={form.farms.length === 1} onClick={() => remove("farms", farm.key)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" disabled={form.farms.length >= MOST.farms} onClick={addFarm}>
          Add a farm
        </button>

        </Part>
        <Part title="Buyers for the straw">
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Buyer</th>
                <th>Takes up to (t)</th>
                <th>Needs at least (t)</th>
                <th>Wettest it takes (%)</th>
                <th>Latitude</th>
                <th>Longitude</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {form.buyers.map((buyer) => (
                <tr key={buyer.key} className={buyer.key === target ? "target" : ""}>
                  <td>
                    <input aria-label="Buyer name" required maxLength={40} pattern=".*\S.*" value={buyer.name} onChange={(e) => edit("buyers", buyer.key, { name: e.target.value })} />
                  </td>
                  <td>{number(`${buyer.name}, takes up to`, buyer.capacity_t, (capacity_t) => edit("buyers", buyer.key, { capacity_t }), 0.1, 1000)}</td>
                  <td>{number(`${buyer.name}, needs at least`, buyer.minimum_t, (minimum_t) => edit("buyers", buyer.key, { minimum_t }), 0, 1000)}</td>
                  <td>{number(`${buyer.name}, wettest straw`, buyer.max_moisture_pct, (max_moisture_pct) => edit("buyers", buyer.key, { max_moisture_pct }), 0, 100)}</td>
                  {spot(buyer.name, buyer, (change) => edit("buyers", buyer.key, change))}
                  <td>
                    <button type="button" aria-label={`Remove ${buyer.name}`} disabled={form.buyers.length === 1} onClick={() => remove("buyers", buyer.key)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" disabled={form.buyers.length >= MOST.buyers} onClick={addBuyer}>
          Add a buyer
        </button>

        </Part>
        <Part title="Trucks you can send">
        <ul className="trucks">
          {form.trucks.map((truck, n) => (
            <li key={truck.key}>
              T{n + 1} carries {number(`Truck ${n + 1}, tonnes`, truck.capacity_t, (capacity_t) => edit("trucks", truck.key, { capacity_t }), 0.5, 40)} t
              <button type="button" aria-label={`Remove truck ${n + 1}`} disabled={form.trucks.length === 1} onClick={() => remove("trucks", truck.key)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={form.trucks.length >= MOST.trucks}
          onClick={() => setForm((old) => ({ ...old, trucks: [...old.trucks, { key: key(), capacity_t: "6" }] }))}
        >
          Add a truck
        </button>

        </Part>
        <Part title="Where everything is">
        <p>
          <label>
            Click the map to place{" "}
            <select value={target} onChange={(event) => setTarget(event.target.value)}>
              {stops.map((stop) => (
                <option key={stop.key} value={stop.key}>
                  {stop.label || "unnamed"}
                  {stop.lat === "" ? " (no place yet)" : ""}
                </option>
              ))}
            </select>
          </label>
        </p>
        <PlacePicker stops={stops} chosen={target} onPlace={place} onChoose={setTarget} />

        </Part>
        <p className="go">
          <button type="submit" className="main" disabled={busy}>
            {busy ? "Planning…" : "Plan this day"}
          </button>
          {sample && (
            <button
              type="button"
              onClick={() => {
                setForm(fromSample(sample));
                setTarget("yard");
                setFileProblem("");
                setProblem("");
              }}
            >
              Back to the example
            </button>
          )}
        </p>
      </form>
      <p className="note">
        Up to {MOST.farms} truck loads, {MOST.trucks} trucks and {MOST.buyers} buyers. A farm with more straw than the largest truck
        carries is split into loads. A plant that takes 100% accepts any straw. The largest days take about 20 seconds. Your day is kept only in this browser; the server
        plans it and forgets it.
      </p>
      <div aria-live="polite">
        {problem && <p role="alert">This day could not be planned. {problem}.</p>}
        {busy && <p role="status">Planning the trucks…</p>}
        {!busy && answer && answer.body !== body && <p role="status" className="told">You changed the day. Plan it again to see new schedules.</p>}
      </div>
      {!busy && answer?.body === body && <ScheduleView title="Your day, planned three ways" {...answer.plans} />}
    </>
  );
}

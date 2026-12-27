import { useMemo, useState } from "react";
import { shortDate, useApi } from "./api";
import { Hero, Part, Switch } from "./Page";
import { ACRES_PER_HA, BLOCKS, useKept, when } from "./pickups";
import PlacePicker, { type Stop } from "./PlacePicker";
import { SceneRow } from "./Scene";
import { Area, Coordinates } from "./Where";

type Booking = { blocks: number[]; village: string; acres: number };
type Machine = {
  id: string;
  owner: string;
  town: string;
  place: { lat: number; lon: number };
  kind: string;
  t_per_h: number;
  inr_per_h: number;
  inr_per_km: number;
  includes: string;
  wettest_pct: number;
  km: number;
  travel_h: number;
  bale_h: number;
  blocks: number;
  work_inr: number;
  drive_inr: number;
  total_inr: number;
  inr_per_t: number;
  first_free: { date: string; block: number } | null;
  week: { date: string; bookings: Booking[] }[];
};
type Fleet = { towns: { name: string; lat: number; lon: number }[]; tonnes: number; machines: Machine[] };
type Hire = { machine: string; owner: string; date: string; first: number; last: number; total_inr: number; place: string };
type Order = "price" | "near" | "soon";

const rupees = (n: number) => `INR ${n.toLocaleString("en-IN")}`;
const dayName = (date: string) => `${new Date(`${date}T00:00`).toLocaleDateString("en-IN", { weekday: "short" })} ${shortDate(date)}`;
const hours = (n: number) => (n < 1 ? `${Math.round(n * 60)} min` : `${n} h`);

/** The farmer's side: which baler, from where, at what price, and when it is free. */
export default function HireView() {
  const [place, setPlace] = useState({ name: "Sangrur", lat: 30.2458, lon: 75.8421 });
  const [hectares, setHectares] = useState(5 / ACRES_PER_HA);
  const [order, setOrder] = useState<Order>("price");
  const [picked, setPicked] = useState<string | null>(null);
  const [hires, setHires] = useKept<Hire[]>("agritrace-hires", [], (kept) => Array.isArray(kept) && kept.every((one) => one?.machine && one.date && one.first && one.last));
  const [problem, setProblem] = useState("");
  const { data, error } = useApi<Fleet>(`/api/balers?lat=${place.lat.toFixed(4)}&lon=${place.lon.toFixed(4)}&hectares=${hectares.toFixed(3)}`);
  const [last, setLast] = useState<Fleet>(); // keeps the page in place while a new price is fetched
  if (data && data !== last) setLast(data);
  const fleet = data ?? last;

  const machines = useMemo(() => {
    const time = (one: Machine) => (one.first_free ? `${one.first_free.date} ${one.first_free.block}` : "9");
    const by: Record<Order, (a: Machine, b: Machine) => number> = {
      price: (a, b) => a.total_inr - b.total_inr,
      near: (a, b) => a.km - b.km,
      soon: (a, b) => time(a).localeCompare(time(b)),
    };
    return [...(fleet?.machines ?? [])].sort((a, b) => by[order](a, b) || a.total_inr - b.total_inr);
  }, [fleet, order]);
  const stops = useMemo<Stop[]>(
    () => [
      { key: "you", label: `Your field, ${place.name}`, kind: "farm", lat: String(place.lat), lon: String(place.lon) },
      ...(fleet?.machines ?? []).map((one): Stop => ({ key: one.id, label: `${one.owner}, ${one.town}`, kind: "buyer", lat: String(one.place.lat), lon: String(one.place.lon) })),
    ],
    [fleet, place],
  );

  if (!fleet) return error ? <p role="alert">Could not load the balers. {error}.</p> : <p role="status">Looking for balers…</p>;
  const chosen = machines.find((one) => one.id === picked) ?? machines[0];
  const others = (one: Machine, date: string, block: number) => one.week.find((day) => day.date === date)?.bookings.find((booking) => booking.blocks.includes(block));
  const mine = (one: Machine, date: string, block: number) => hires.find((hire) => hire.machine === one.id && hire.date === date && hire.first <= block && block <= hire.last);
  const free = (one: Machine, date: string, first: number) =>
    first + one.blocks - 1 <= 4 && BLOCKS.slice(first - 1, first - 1 + one.blocks).every((block) => !others(one, date, block) && !mine(one, date, block));
  const soonest = (one: Machine) => one.week.flatMap((day) => BLOCKS.map((block) => ({ date: day.date, block }))).find(({ date, block }) => free(one, date, block));
  const move = (name: string, lat: number, lon: number) => setPlace({ name, lat, lon });
  const hire = (date: string, first: number) => {
    if (!free(chosen, date, first)) return setProblem(`Your job needs ${chosen.blocks} blocks in a row, and they are not all free from ${when(first).split(" to ")[0]} on ${dayName(date)}`);
    setProblem("");
    setHires([...hires, { machine: chosen.id, owner: chosen.owner, date, first, last: first + chosen.blocks - 1, total_inr: chosen.total_inr, place: place.name }]);
  };
  const best = machines.slice(0, 3);
  const current = hires.filter((one) => one.date >= fleet.machines[0].week[0].date);

  return (
    <>
      <Hero
        title="Hire a baler near you"
        intro={<p>{fleet.machines.length} balers around Sangrur. Say where your field is and how big it is, and see what each would cost you and when it is free.</p>}
      >
        <div className="hero-tools">
          <label>
            Field near{" "}
            <select
              value={fleet.towns.some((town) => town.name === place.name) ? place.name : ""}
              onChange={(event) => {
                const town = fleet.towns.find((one) => one.name === event.target.value)!;
                move(town.name, town.lat, town.lon);
              }}
            >
              {!fleet.towns.some((town) => town.name === place.name) && <option value="">{place.name}</option>}
              {fleet.towns.map((town) => (
                <option key={town.name}>{town.name}</option>
              ))}
            </select>
          </label>
          <Area hectares={hectares} onChange={setHectares} min={0.2} max={40} />
          <Switch<Order>
            label="Sort by"
            options={[
              ["price", "Cheapest"],
              ["near", "Nearest"],
              ["soon", "Free soonest"],
            ]}
            value={order}
            onChange={setOrder}
          />
        </div>
        <SceneRow
          of="balers"
          shape={String(best.length)}
          live={{ blocks: best.map((one) => BLOCKS.map((block) => (mine(one, one.week[0].date, block) ? "own" : others(one, one.week[0].date, block) ? "booked" : "free"))) }}
          stands={best.map((one) => {
            const at = soonest(one);
            return {
              key: one.id,
              name: one.owner,
              big: rupees(one.total_inr),
              lines: [`${one.kind}, ${one.km} km away in ${one.town}`, at ? `free ${dayName(at.date)}, ${when(at.block)}` : one.blocks > 4 ? "too long for one day" : "no free time this week"],
              pressed: one.id === chosen.id,
              onPress: () => setPicked(one.id),
            };
          })}
        />
        <p className="key">The four spots before each baler are tomorrow's blocks: a bale means another farmer has it, a flag is yours.</p>
      </Hero>

      <Part name="fleet" title="Every baler, and what it would cost you">
        <p>
          For {(hectares * ACRES_PER_HA).toFixed(1)} acres near {place.name}, about {fleet.tonnes.toFixed(1)} t of straw. Press one to see its week.
        </p>
        <div className="choices machines">
          {machines.map((one) => {
            const at = soonest(one);
            const taken = one.week.reduce((sum, day) => sum + day.bookings.reduce((n, booking) => n + booking.blocks.length, 0), 0);
            return (
              <button type="button" key={one.id} className="choice" aria-pressed={one.id === chosen.id} onClick={() => setPicked(one.id)}>
                <span className="name">{one.owner}</span>
                <small>
                  {one.kind} from {one.town}, {one.km} km away
                </small>
                <b>{rupees(one.total_inr)}</b>
                <small>
                  {rupees(one.work_inr)} for {hours(one.bale_h)} of baling, {rupees(one.drive_inr)} for the drive
                </small>
                <span className="week" title={`${taken} of 28 blocks taken`} aria-label={`${taken} of 28 blocks taken this week`}>
                  {one.week.map((day) => (
                    <i key={day.date}>
                      {BLOCKS.map((block) => (
                        <u key={block} className={mine(one, day.date, block) ? "mine" : others(one, day.date, block) ? "taken" : ""} />
                      ))}
                    </i>
                  ))}
                </span>
                <small>
                  <strong>{at ? `Free ${dayName(at.date)}, ${when(at.block)}` : one.blocks > 4 ? "Longer than one day" : "Full this week"}</strong>
                </small>
              </button>
            );
          })}
        </div>
      </Part>

      <Part name="calendar" title={`Who has the ${chosen.owner} baler this week?`}>
        <p>
          {chosen.blocks > 4
            ? `This baler would need ${hours(Math.round((chosen.travel_h + chosen.bale_h) * 10) / 10)}, more than one day. Enter a smaller area, or choose a faster baler.`
            : `Your job takes ${chosen.blocks} ${chosen.blocks === 1 ? "block" : "blocks"} of 3 hours with the drive. Press a free time to book it.`}
        </p>
        <div className="scroll">
          <table className="grid calendar">
            <thead>
              <tr>
                <th>Day</th>
                {BLOCKS.map((block) => (
                  <th key={block}>{when(block)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chosen.week.map((day) => (
                <tr key={day.date}>
                  <th>{dayName(day.date)}</th>
                  {BLOCKS.map((block) => {
                    const other = others(chosen, day.date, block);
                    const own = mine(chosen, day.date, block);
                    return (
                      <td key={block} className={own ? "changed" : other ? "done" : "trip"}>
                        {own ? (
                          <>
                            <b>Yours</b>
                            <small>{own.place}</small>
                          </>
                        ) : other ? (
                          <>
                            <b>Taken</b>
                            <small>
                              Farm in {other.village}, {other.acres} acres
                            </small>
                          </>
                        ) : (
                          <button type="button" disabled={chosen.blocks > 4} onClick={() => hire(day.date, block)} aria-label={`Book ${dayName(day.date)} from ${when(block)}`}>
                            Free
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {problem && <p role="alert">{problem}.</p>}
        <ul className="facts">
          <li>
            <b>{chosen.t_per_h} t an hour</b> of straw baled
          </li>
          <li>
            <b>{rupees(chosen.inr_per_h)} an hour</b>, and {rupees(chosen.inr_per_km)} for each km there and back
          </li>
          <li>
            <b>Comes with</b> {chosen.includes}
          </li>
          <li>
            <b>Up to {chosen.wettest_pct}% moisture</b>, wetter straw blocks it
          </li>
          <li>
            <b>{rupees(chosen.inr_per_t)}</b> for each tonne of yours
          </li>
        </ul>
      </Part>

      {current.length > 0 && (
        <Part name="mine" title="Your bookings">
          <ul className="missed">
            {current.map((one) => (
              <li key={`${one.machine} ${one.date} ${one.first}`}>
                <span>
                  <b>{one.owner}</b>, {dayName(one.date)}, {when(one.first, one.last)}, for the field near {one.place}: {rupees(one.total_inr)}
                </span>{" "}
                <button type="button" onClick={() => setHires(hires.filter((other) => other !== one))}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </Part>
      )}

      <Part name="where" title="Where do they come from?">
        <p>Green is your field, brown is where a baler stands. Click the map to move your field, or press a baler.</p>
        <Coordinates label="Or type your field's coordinates" action="Put it there" onPlace={(lat, lon) => move(`${lat.toFixed(3)}, ${lon.toFixed(3)}`, lat, lon)} />
        <PlacePicker
          stops={stops}
          chosen={picked ?? "you"}
          onPlace={(lat, lon) => move(`${Number(lat).toFixed(3)}, ${Number(lon).toFixed(3)}`, Number(lat), Number(lon))}
          onChoose={(key) => setPicked(key === "you" ? null : key)}
        />
      </Part>
      <p className="note below">
        The balers, their prices and other farmers' bookings are invented; the towns are real. Distance is the straight line times 1.3. Your bookings stay in
        this browser.
      </p>
    </>
  );
}

import { useRef, useState } from "react";
import { type Comparison, lotName, type Method, METHOD_KEYS, METHODS } from "./api";
import Compare from "./Compare";
import Fairness from "./Fairness";
import Fragility from "./Fragility";
import Moisture from "./Moisture";
import { Hero, Part, Switch } from "./Page";
import { when } from "./pickups";
import Race from "./Race";
import RouteMap from "./RouteMap";
import TruckGrid from "./TruckGrid";

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;

const LOADED_T_PER_HA = 3.75 / 0.85; // our assumed likely straw for a buyer, with its water: backend/app/straw.py
const INR_PER_T = 2400; // the invented price of a direct sale: backend/app/offers.py

export default function ScheduleView({ day, fair, title = "Today's collection schedule", ...plans }: Comparison & { title?: string }) {
  const { manual, optimised } = plans;
  const [method, setMethod] = useState<Method>("optimised");
  const [chosen, setChosen] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const plan = plans[method];
  const saved = manual.uncollected_t - optimised.uncollected_t;
  const extraKm = optimised.travel_km - manual.travel_km;
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const villages = new Set(day.lots.map((lot) => lot.village)).size;
  const limited = day.buyers.some((buyer) => buyer.max_moisture_pct !== null && buyer.max_moisture_pct < 100);

  const parts: [string, string][] = [
    ["compare", "Compare plans"],
    ...(day.yard ? ([["map", "Map"]] as [string, string][]) : []),
    ["timetable", "Timetable"],
    ["race", "Race"],
    ["left", "Left behind"],
    ...(limited ? ([["moisture", "Moisture"]] as [string, string][]) : []),
    ["villages", "Villages"],
    ["risk", "Bad days"],
  ];
  const go = (name: string) =>
    page.current!.querySelector(`[data-part="${name}"]`)!.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  const showOnMap = (lot: string | null) => {
    setChosen(lot);
    if (lot !== null) go("map");
  };
  const choosePlan = (key: Method) => {
    setMethod(key);
    setChosen(null);
  };
  const switcher = <Switch label="Plan shown" options={METHOD_KEYS.map((key) => [key, METHODS[key]])} value={method} onChange={choosePlan} />;

  return (
    <div className="schedule" ref={page}>
      <Hero
        title={title}
        intro={
          <p>
            {count(day.lots.length, "load")} of straw from {count(villages, "village")} must leave the field before each farmer's deadline.{" "}
            {count(day.trucks.length, "truck")} can make one trip in each of {day.blocks.length} time blocks of 3 hours, to{" "}
            {count(day.buyers.length, "buyer")}. We plan the same day three ways.
          </p>
        }
      >
        <section data-part="compare" aria-label="Which plan leaves the least straw?">
          <h2>Which plan leaves the least straw?</h2>
          <p className="result">
            {saved > 0 ? `Our plan collects ${saved.toFixed(1)} t more straw than the manual one` : "Our plan collects as much straw as the manual one"}
            {extraKm >= 0.5 && ` for ${extraKm.toFixed(0)} km more driving`}
            {extraKm <= -0.5 && ` with ${(-extraKm).toFixed(0)} km less driving`}
            {". "}
            {optimised.proven_best ? "It is proven best for this model." : "It is the best found in the time limit."}
          </p>
          <Compare plans={plans} method={method} onChoose={choosePlan} />
        </section>
      </Hero>
      <div className="jump" role="group" aria-label="Parts of this page">
        {parts.map(([name, words]) => (
          <button key={name} onClick={() => go(name)}>
            {words}
          </button>
        ))}
      </div>

      <table className="block-key">
        <tbody>
          <tr>
            <th scope="row">Block</th>
            {day.blocks.map((block) => (
              <th scope="col" key={block}>
                {block}
              </th>
            ))}
          </tr>
          <tr>
            <th scope="row">Time</th>
            {day.blocks.map((block) => (
              <td key={block}>{when(block)}</td>
            ))}
          </tr>
        </tbody>
      </table>

      {day.yard && (
        <Part name="map" title="Where the trucks go" side={switcher}>
          <RouteMap day={day} plan={plan} chosen={chosen} pointed={pointed} onChoose={setChosen} />
        </Part>
      )}

      <Part name="timetable" title="Who collects what, and when" side={switcher}>
        {day.yard && <p>Press a trip to see it on the map with its details.</p>}
        <TruckGrid day={day} plan={plan} pick={day.yard ? { chosen, onChoose: showOnMap, onPoint: setPointed } : undefined} />
      </Part>

      <Part name="race" title="Which plan gets ahead, block by block?">
        <Race day={day} plans={plans} />
      </Part>

      {saved > 0.05 && (
        <Part name="worth" title="What is the extra straw worth?">
          <p>
            Our plan collects <b>{saved.toFixed(1)} t</b> that the manual one leaves behind. On our assumptions that is:
          </p>
          <ul className="shapes">
            <li>
              <b>{(saved / LOADED_T_PER_HA).toFixed(1)} ha</b>
              <span>of field cleared before the deadline</span>
            </li>
            <li>
              <b>INR {Math.round(saved * INR_PER_T).toLocaleString("en-IN")}</b>
              <span>of straw sold, not left</span>
            </li>
            <li>
              <b>{(Math.max(0, extraKm) / saved).toFixed(1)} km</b>
              <span>of extra driving for each extra tonne</span>
            </li>
          </ul>
          <p className="note">
            Assumes {LOADED_T_PER_HA.toFixed(1)} t of loaded straw a hectare and an invented INR {INR_PER_T.toLocaleString("en-IN")} a tonne, before costs.
          </p>
        </Part>
      )}

      <Part name="left" title="Straw left behind" side={switcher}>
        {plan.uncollected_lots.length === 0 ? (
          <p className="all-clear">Nothing. The {METHODS[method].toLowerCase()} plan collects every load.</p>
        ) : (
          <>
            <p>The {METHODS[method].toLowerCase()} plan cannot collect these loads in time.</p>
            <ul className="missed">
              {plan.uncollected_lots.map((id) => {
                const lot = lots.get(id)!;
                return (
                  <li key={id}>
                    <i className="bale" aria-hidden="true" />
                    <div>
                    <b>{lotName(lot)}</b>
                    , {lot.tonnes} t, could be collected in{" "}
                    {lot.first_block === lot.last_block
                      ? `block ${lot.first_block} only`
                      : `blocks ${lot.first_block} to ${lot.last_block}`}
                    {lot.moisture_pct !== null && `, ${lot.moisture_pct}% moisture`}
                    {day.buyers.every((b) => b.max_moisture_pct !== null && (lot.moisture_pct === null || lot.moisture_pct > b.max_moisture_pct)) &&
                      ". Too wet for every plant: dry it or find another use"}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Part>

      {limited && (
        <Part name="moisture" title="Which plant takes which straw?" side={switcher}>
          <Moisture day={day} plan={plan} method={method} />
        </Part>
      )}

      <Part name="villages" title="Is every village served fairly?" side={switcher}>
        <Fairness plans={plans} fair={fair} method={method} />
      </Part>

      <Part name="risk" title="What if the day goes wrong?">
        <Fragility plans={plans} />
      </Part>
    </div>
  );
}

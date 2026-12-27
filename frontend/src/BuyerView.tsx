import { useEffect, useState } from "react";
import { buyerName, type Comparison, lotName, type Method, METHOD_KEYS, METHODS, truckColour } from "./api";
import { Hero, Part, Switch } from "./Page";
import { SceneRow } from "./Scene";
import TruckIcon from "./TruckIcon";

const STEP_MS = 1600;

/** What each plant gets: how full, when, and from which farms. */
export default function BuyerView({ day, fair: _fair, ...plans }: Comparison) {
  const [method, setMethod] = useState<Method>("optimised");
  const [upTo, setUpTo] = useState(day.blocks.length); // blocks delivered so far
  const [playing, setPlaying] = useState(false);
  const plan = plans[method];
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const result = (key: Method, id: string) => plans[key].buyers.find((b) => b.id === id)!;
  const arrived = (id: string) => day.blocks.slice(0, upTo).reduce((sum, block) => sum + result(method, id).arrivals_t[block], 0);
  const met = (key: Method) => day.buyers.filter((buyer) => buyer.minimum_t > 0 && result(key, buyer.id).short_t === 0).length;
  const asking = day.buyers.filter((buyer) => buyer.minimum_t > 0).length;
  const most = Math.max(...plan.trips.map((trip) => trip.tonnes), 1);

  useEffect(() => {
    if (!playing) return;
    if (upTo >= day.blocks.length) return setPlaying(false);
    const timer = setTimeout(() => setUpTo(upTo + 1), upTo === 0 ? 700 : STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, upTo, day]);

  const show = (blocks: number) => {
    setPlaying(false);
    setUpTo(blocks);
  };
  const switcher = <Switch label="Plan shown" options={METHOD_KEYS.map((key) => [key, METHODS[key]])} value={method} onChange={setMethod} />;

  return (
    <div className="buyers">
      <Hero
        title="What each plant receives"
        intro={
          <p>
            {asking === 0
              ? "No plant has a minimum order on this day, only a limit on what it can take."
              : `A plant plans its work around a minimum order. Our plan meets ${met("optimised")} of ${asking}; the manual one meets ${met("manual")}.`}
          </p>
        }
      >
        <div className="hero-tools">
          {switcher}
          <button
            className="play"
            onClick={() => {
              if (playing) return setPlaying(false);
              if (upTo >= day.blocks.length) setUpTo(0);
              setPlaying(true);
            }}
          >
            <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span> {playing ? "Pause" : "Play the deliveries"}
          </button>
          <Switch
            label="Deliveries up to"
            options={[[0, "Morning"], ...day.blocks.map((block, n): [number, string] => [n + 1, `Block ${block}`])]}
            value={upTo}
            onChange={show}
          />
        </div>
        <SceneRow
          of="silos"
          shape={day.buyers.map((b) => `${b.id}${b.minimum_t}`).join()}
          live={{
            levels: day.buyers.map((buyer) => arrived(buyer.id) / buyer.capacity_t),
            marks: day.buyers.map((buyer) => (buyer.minimum_t > 0 ? buyer.minimum_t / buyer.capacity_t : null)),
          }}
          stands={day.buyers.map((buyer) => {
            const now = arrived(buyer.id);
            return {
              key: buyer.id,
              name: buyerName(day, buyer.id),
              big: `${now.toFixed(1)} t`,
              lines: [
                `of ${buyer.capacity_t} t it can take`,
                buyer.minimum_t === 0 ? "no minimum order" : now >= buyer.minimum_t - 0.001 ? `minimum of ${buyer.minimum_t} t met` : `${(buyer.minimum_t - now).toFixed(1)} t below its minimum`,
                ...(buyer.max_moisture_pct !== null && buyer.max_moisture_pct < 100 ? [`straw up to ${buyer.max_moisture_pct}% moisture`] : []),
              ],
            };
          })}
        />
        <p className="key">The straw in each silo is what has arrived. The white ring is the plant's minimum order.</p>
      </Hero>

      <Part title="Does every plant get its minimum order?">
        <div className="orders">
          {day.buyers.map((buyer) => (
            <div key={buyer.id}>
              <h3>{buyerName(day, buyer.id)}</h3>
              <p>
                {buyer.minimum_t > 0 ? `Needs at least ${buyer.minimum_t} t, takes up to ${buyer.capacity_t} t.` : `Takes up to ${buyer.capacity_t} t, with no minimum.`}
              </p>
              {METHOD_KEYS.map((key) => {
                const got = result(key, buyer.id);
                return (
                  <div className="fill" key={key}>
                    <span>{METHODS[key]}</span>
                    <div className="bar" aria-hidden="true">
                      <i className={key === "optimised" ? "ours" : ""} style={{ width: `${got.capacity_used_pct}%` }} />
                      {buyer.minimum_t > 0 && <u style={{ left: `${(100 * buyer.minimum_t) / buyer.capacity_t}%` }} />}
                    </div>
                    <b>
                      {got.delivered_t.toFixed(1)} t
                      <small className={got.short_t > 0 ? "short" : ""}>
                        {buyer.minimum_t === 0 ? `${got.capacity_used_pct.toFixed(0)}% full` : got.short_t > 0 ? `${got.short_t.toFixed(1)} t short` : "order met"}
                      </small>
                    </b>
                  </div>
                );
              })}
              {result("optimised", buyer.id).short_t > 0 && (
                <p role="alert">Warning: even our plan leaves this plant {result("optimised", buyer.id).short_t.toFixed(1)} t below its minimum order.</p>
              )}
            </div>
          ))}
        </div>
      </Part>

      <Part title="When does the straw arrive?" side={switcher}>
        <div className="scroll">
          <table className="arrivals">
            <thead>
              <tr>
                <th>Plant</th>
                {day.blocks.map((block, n) => (
                  <th key={block}>
                    Block {block}
                    <small>
                      hours {n * 3} to {n * 3 + 3}
                    </small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {day.buyers.map((buyer) => (
                <tr key={buyer.id}>
                  <th>{buyerName(day, buyer.id)}</th>
                  {day.blocks.map((block) => {
                    const trips = plan.trips.filter((trip) => trip.buyer === buyer.id && trip.block === block);
                    return (
                      <td key={block}>
                        {trips.map((trip) => {
                          const size = 1.1 + 1.5 * Math.sqrt(trip.tonnes / most);
                          return <i key={trip.lot} className="bale" title={`${lotName(lots.get(trip.lot)!)}, ${trip.tonnes} t`} style={{ width: `${size}rem`, height: `${size}rem` }} />;
                        })}
                        <b>{trips.length ? `${trips.reduce((sum, trip) => sum + trip.tonnes, 0).toFixed(1)} t` : "none"}</b>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">Each bale is one truck load; a bigger bale is a heavier load.</p>
      </Part>

      <Part title="Which farms fill each plant?" side={switcher}>
        <div className="orders">
          {day.buyers.map((buyer) => {
            const trips = plan.trips.filter((trip) => trip.buyer === buyer.id);
            const got = result(method, buyer.id);
            return (
              <div key={buyer.id}>
                <h3>{buyerName(day, buyer.id)}</h3>
                <p>{got.km_per_tonne === null ? "Nothing is delivered under this plan." : `${got.km_per_tonne.toFixed(2)} km of driving for each tonne.`}</p>
                <ul className="feeds">
                  {trips.map((trip) => (
                    <li key={trip.lot}>
                      <TruckIcon colour={truckColour(day, trip.truck)} />
                      <span>
                        <b>{lotName(lots.get(trip.lot)!)}</b>
                        <small>
                          {trip.tonnes} t with {trip.truck} in block {trip.block}
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Part>
    </div>
  );
}

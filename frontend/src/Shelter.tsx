import { useApi } from "./api";
import { Part } from "./Page";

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

/** The dispatcher's side of a rainy day: plan it again with a covered store and one hired truck. */
export default function Shelter({ dayId }: { dayId: string }) {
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
        <Part title="What if the dispatcher plans around the rain?">
          <Compare nothing={today} advice={best} />
        </Part>
      )}
      <Part title="How the dispatcher would do it">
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
        This counts loads no truck collects on the day. Farms, trucks and the store are invented. The store
        holds 60 t and starts with 48 t. Straw a plant can take is still sold; the store gets only the rest.
      </p>
      </Part>
    </>
  );
}

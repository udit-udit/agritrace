import { useState } from "react";
import { shortDate, useApi } from "./api";

type Week = { week: number; from: string; to: string; expected_t: number; rainy_t: number; need_t: number; status: string };

const tonnes = (t: number) => t.toLocaleString("en-IN");

/** A heads-up for buyers, from the fields maturing on the chosen image date. */
export default function Alerts({ date }: { date: string }) {
  const [share, setShare] = useState(10);
  const { data, error } = useApi<{ standing_t: number; weeks: Week[] }>(`/api/crops/alerts/${date}?share=${share}`);

  return (
    <>
      <h3>Buyer alerts for the three weeks after {shortDate(date)}</h3>
      <label>
        Share of farmers who sell to our buyers{" "}
        <select value={share} onChange={(event) => setShare(Number(event.target.value))}>
          {[1, 2, 5, 10, 25, 50, 100].map((n) => (
            <option key={n} value={n}>
              {n}%
            </option>
          ))}
        </select>
      </label>
      {error ? (
        <p role="alert">Could not load the alerts. {error}.</p>
      ) : !data ? (
        <p role="status">Working out the weeks…</p>
      ) : data.standing_t === 0 ? (
        <p>No field is marked maturing on this image, so there is nothing to forecast from it.</p>
      ) : (
        <div className="scroll">
          <table className="proof">
            <thead>
              <tr>
                <th>Week</th>
                <th>Expected straw</th>
                <th>Buyers need</th>
                <th>Alert</th>
              </tr>
            </thead>
            <tbody>
              {data.weeks.map((row) => (
                <tr key={row.week}>
                  <td>
                    {shortDate(row.from)} to {shortDate(row.to)}
                  </td>
                  <td>
                    <b>{tonnes(row.expected_t)} t</b> <small>{tonnes(row.rainy_t)} t if rain delays a week</small>
                  </td>
                  <td>{tonnes(row.need_t)} t</td>
                  <td>
                    <b>{row.status}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="note">
        An estimate on assumed chances, not a forecast: 25%, 45% and 20% that a maturing field is cut in the first, second and third week.
        Buyers need their invented minimum orders every day. Fields already cut are left out.
      </p>
    </>
  );
}

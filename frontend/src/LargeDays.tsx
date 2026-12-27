import { Part } from "./Page";
import { type Method, METHOD_KEYS, METHODS, useApi } from "./api";

type Row = Record<Method, { left_t: number; km: number }> & { day: number; asked_t: number; seconds: number; proven_best: boolean };
type Large = { farms: number; trucks: number; days: Row[] };

/** Saved results on much bigger days, to show how far the planner stretches. */
export default function LargeDays() {
  const { data, error } = useApi<Large>("/api/large-day");
  if (error) return <p role="alert">Could not load the large days. {error}.</p>;
  if (!data) return <p role="status">Loading the large days…</p>;
  const longest = Math.max(...data.days.map((row) => row.seconds));
  const proven = data.days.filter((row) => row.proven_best).length;

  return (
    <Part title={`Does it still work with ${data.farms} farms and ${data.trucks} trucks?`}>
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th>Straw left</th>
              <th>Asked</th>
              {METHOD_KEYS.map((key) => (
                <th key={key}>{METHODS[key]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.days.map((row) => (
              <tr key={row.day}>
                <th>Day {row.day}</th>
                <td>{row.asked_t.toFixed(0)} t</td>
                {METHOD_KEYS.map((key) => (
                  <td key={key} className={key === "optimised" ? "ours" : ""}>
                    {row[key].left_t.toFixed(1)} t<small>{row[key].km.toLocaleString("en-IN")} km</small>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Five invented days, planned beforehand and saved: planning took up to {longest} seconds a day on a laptop. Plans proven best:{" "}
        {proven} of {data.days.length}; the others are the best found in the time limit.
      </p>
    </Part>
  );
}

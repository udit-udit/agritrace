import { type BreakdownTest, useApi } from "./api";

/** One random breakdown on each of the 500 days. */
export default function BreakdownTestSection() {
  const { data, error } = useApi<BreakdownTest>("/api/breakdowns");
  if (error) return <p role="alert">Could not load the breakdown results. {error}.</p>;
  if (!data) return <p role="status">Loading breakdown results…</p>;
  const [low, high] = data.mean_saved_95_range_t;
  const rows = [
    ["Average straw left uncollected", `${data.mean_missed_t.nothing.toFixed(1)} t`, `${data.mean_missed_t.repaired.toFixed(1)} t`],
    ["Buyers' minimum orders met", `${data.orders_met_pct.nothing.toFixed(1)}%`, `${data.orders_met_pct.repaired.toFixed(1)}%`],
  ];

  return (
    <>
      <h2>When a truck breaks down, the repair wins back {data.recovery_pct.toFixed(0)}% of the straw it would cost</h2>
      <p>
        We broke one random truck at a random time on each of the {data.days} days. Without a breakdown, our plan leaves{" "}
        {data.mean_missed_t.morning.toFixed(1)} t on an average day.
      </p>
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <td></td>
              <th>Do nothing</th>
              <th>Repaired</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, nothing, repaired]) => (
              <tr key={label}>
                <th>{label}</th>
                <td>{nothing}</td>
                <td className="ours">{repaired}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>
        <li>
          Saves {data.mean_saved_t.toFixed(1)} t per breakdown on average (95% range {low.toFixed(1)} to {high.toFixed(1)} t), for{" "}
          {data.mean_extra_km.toFixed(0)} km more driving
        </li>
        <li>
          Better than doing nothing on {data.days_better} days, the same on {data.days_equal}, worse on {data.days_worse}
        </li>
        <li>Keeps {data.promised_kept_pct.toFixed(0)}% of the later trips whose truck still worked exactly as promised</li>
        <li>
          Drops {data.promised_dropped_pct.toFixed(0)}% of those farms to make room for heavier loads. This saves the most straw
          overall but is hard on small farms.
        </li>
      </ul>
      <p className="note">
        On {data.days_proven_best} days both the plan and its repair are proven best for our model. The rest are the best found in
        the time limit.
      </p>
    </>
  );
}

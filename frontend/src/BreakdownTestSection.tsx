import { type BreakdownTest, type RepairRule, useApi } from "./api";
import { Part } from "./Page";
import Versus from "./Versus";

const COLUMNS = { nothing: "Do nothing", most_straw: "Most straw", keep_farms: "Keep farms" };
type Shown = {
  mean_missed_t: number;
  orders_met_pct: number;
  recovery_pct: number;
  dropped_pct: number;
  mean_extra_km: number;
};

function range(rule: RepairRule) {
  const [low, high] = rule.mean_saved_95_range_t;
  return `${low.toFixed(1)} to ${high.toFixed(1)} t`;
}

/** One random breakdown on each of the 500 days. */
export default function BreakdownTestSection() {
  const { data, error } = useApi<BreakdownTest>("/api/breakdowns");
  if (error) return <p role="alert">Could not load the breakdown results. {error}.</p>;
  if (!data) return <p role="status">Loading breakdown results…</p>;
  const { most_straw: most, keep_farms: kinder } = data;

  return (
    <Part title="What if a truck breaks down on every one of those days?">
      <p className="result">The repair wins back {most.recovery_pct.toFixed(0)}% of the straw a breakdown would cost.</p>
      <p>
        We broke one random truck at a random time on each of the {data.days} days. Without a breakdown, our plan leaves{" "}
        {data.morning_mean_missed_t.toFixed(1)} t on an average day.
      </p>
      <Versus<keyof typeof COLUMNS, Shown>
        columns={COLUMNS}
        ours="most_straw"
        results={{
          nothing: { ...data.nothing, recovery_pct: 0, dropped_pct: 0, mean_extra_km: 0 },
          most_straw: { ...most, dropped_pct: data.most_straw_dropped_pct },
          keep_farms: { ...kinder, dropped_pct: 0 },
        }}
        rows={[
          { label: "Average straw left uncollected", value: (r) => r.mean_missed_t, unit: " t" },
          { label: "Lost straw won back", value: (r) => r.recovery_pct, unit: "%" },
          { label: "Farms dropped though their truck still works", value: (r) => r.dropped_pct, unit: "%" },
          { label: "Buyers' minimum orders met", value: (r) => r.orders_met_pct, unit: "%" },
          { label: "Extra driving per day", value: (r) => r.mean_extra_km, unit: " km" },
        ]}
      />
      <p>
        Saving the most straw means some small farms lose their pickup to heavier loads. The Keep farms rule never does that,
        but wins back less. The dispatcher chooses on the Truck breakdown page.
      </p>
      <ul>
        <li>
          Most straw saves {most.mean_saved_t.toFixed(1)} t per breakdown (95% range {range(most)}). It beat doing nothing on{" "}
          {most.days_better} days, matched it on {most.days_equal} and was worse on {most.days_worse}.
        </li>
        <li>
          Keep farms saves {kinder.mean_saved_t.toFixed(1)} t (95% range {range(kinder)}). It beat doing nothing on{" "}
          {kinder.days_better} days, matched it on {kinder.days_equal} and was worse on {kinder.days_worse}.
        </li>
      </ul>
      <p className="note">
        On {data.days_proven_best} days the plan and both repairs are proven best for our model. The rest are the best found in
        the time limit.
      </p>
    </Part>
  );
}

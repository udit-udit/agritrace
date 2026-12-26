import { type Benchmark, useApi } from "./api";
import Versus from "./Versus";

export default function BenchmarkView() {
  const { data, error } = useApi<Benchmark>("/api/benchmark");
  if (error) return <p role="alert">Could not load the test results. {error}.</p>;
  if (!data) return <p role="status">Loading results…</p>;
  const { manual, optimised, saved_t } = data;
  const [low, high] = saved_t.mean_95_range;

  return (
    <>
      <h2>
        Over {data.days} simulated days, planning collects {saved_t.mean.toFixed(1)} t more per day
      </h2>
      <p>
        Both schedules ran on the same {data.days} random days with {data.lots.toLocaleString("en-IN")} lots. The 95% range
        for the average gain is {low.toFixed(1)} to {high.toFixed(1)} t.
      </p>
      <Versus
        rows={[
          { label: "Straw left uncollected", manual: manual.missed_share_pct, optimised: optimised.missed_share_pct, unit: "%" },
          { label: "Buyers' minimum orders met", manual: manual.buyer_orders_met_pct, optimised: optimised.buyer_orders_met_pct, unit: "%" },
          { label: "Buyer capacity used", manual: manual.buyer_capacity_used_pct, optimised: optimised.buyer_capacity_used_pct, unit: "%" },
          { label: "Average travel per day", manual: manual.mean_travel_km, optimised: optimised.mean_travel_km, unit: " km" },
          { label: "Travel per tonne", manual: manual.km_per_tonne, optimised: optimised.km_per_tonne, unit: " km", places: 2 },
        ]}
      />
      <h3>Day by day</h3>
      <ul>
        <li>Less straw left behind on {data.days_less_missed} days</li>
        <li>The same amount on {data.days_equal_missed} days</li>
        <li>More on {data.days_more_missed} days</li>
      </ul>
      <p className="note">
        {data.days_proven_best} plans are proven best for our model. The other {data.days - data.days_proven_best} are the best
        found in the time limit. These days are randomly generated, so the figures do not describe real farms. The manual rule
        does not look at minimum orders.
      </p>
    </>
  );
}

import { type Benchmark, type BenchmarkMethod, type Gain, type Method, METHODS, useApi } from "./api";
import BreakdownTestSection from "./BreakdownTestSection";
import LargeDays from "./LargeDays";
import Versus from "./Versus";

function GainRow({ rule, gain }: { rule: string; gain: Gain }) {
  const [low, high] = gain.mean_95_range_t;
  return (
    <tr>
      <th>{rule}</th>
      <td>
        {gain.mean_t.toFixed(1)} t<small>95% range {low.toFixed(1)} to {high.toFixed(1)} t</small>
      </td>
      <td>{gain.days_less_missed}</td>
      <td>{gain.days_equal_missed}</td>
      <td>{gain.days_more_missed}</td>
    </tr>
  );
}

export default function BenchmarkView() {
  const { data, error } = useApi<Benchmark>("/api/benchmark");
  if (error) return <p role="alert">Could not load the test results. {error}.</p>;
  if (!data) return <p role="status">Loading results…</p>;

  return (
    <>
      <h2>Our plan leaves the least straw behind over {data.days} simulated days</h2>
      <p>
        All three schedules ran on the same {data.days} random days with {data.lots.toLocaleString("en-IN")} lots.
      </p>
      <Versus<Method, BenchmarkMethod>
        columns={METHODS}
        ours="optimised"
        results={data}
        rows={[
          { label: "Straw left uncollected", value: (m) => m.missed_share_pct, unit: "%" },
          { label: "Buyers' minimum orders met", value: (m) => m.buyer_orders_met_pct, unit: "%" },
          { label: "Buyer capacity used", value: (m) => m.buyer_capacity_used_pct, unit: "%" },
          { label: "Average travel per day", value: (m) => m.mean_travel_km, unit: " km" },
          { label: "Travel per tonne", value: (m) => m.km_per_tonne, unit: " km", places: 2 },
        ]}
      />
      <h3>Our plan against each rule, day by day</h3>
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th>Compared with</th>
              <th>Extra straw per day</th>
              <th>Days we left less</th>
              <th>Days equal</th>
              <th>Days we left more</th>
            </tr>
          </thead>
          <tbody>
            <GainRow rule="Manual" gain={data.gain_over_manual} />
            <GainRow rule="Deadline first" gain={data.gain_over_deadline} />
          </tbody>
        </table>
      </div>
      <p className="note">
        {data.days_proven_best} of our plans are proven best for our model. The other {data.days - data.days_proven_best} are
        the best found in the time limit. These days are randomly generated, so the figures do not describe real farms. The two
        simple rules do not look at minimum orders.
      </p>
      <LargeDays />
      <BreakdownTestSection />
    </>
  );
}

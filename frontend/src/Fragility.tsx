import { type Method, METHODS, type Plan } from "./api";
import Versus from "./Versus";

/** How each plan holds up on the same many days of breakdowns, late farms and rain. */
export default function Fragility({ plans }: { plans: Record<Method, Plan> }) {
  const days = plans.optimised.risk.days.toLocaleString("en-IN");
  return (
    <>
      <h3>If things go wrong and nobody replans</h3>
      <Versus<Method, Plan>
        columns={METHODS}
        ours="optimised"
        results={plans}
        rows={[
          { label: "Straw left if all goes well", value: (p) => p.uncollected_t, unit: " t" },
          { label: `Average left over ${days} days`, value: (p) => p.risk.average_t, unit: " t" },
          { label: "Average of the worst fifth", value: (p) => p.risk.worst_fifth_t, unit: " t" },
          { label: "Days something planned fails", value: (p) => p.risk.hurt_pct, unit: "%", places: 0 },
        ]}
      />
      <p className="note">
        Assumed chances: each truck breaks down on 10% of days, each farm is not ready for its first block 10% of the time, and rain
        stops a block 5% of the time. Every plan faces the same days. A repair on the Truck breakdown tab would recover some of this.
      </p>
    </>
  );
}

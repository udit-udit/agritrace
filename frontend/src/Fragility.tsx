import { type Method, METHOD_KEYS, METHODS, type Plan } from "./api";
import { baleKey, tonnesPerBale } from "./Compare";
import { SceneRow } from "./Scene";
import Versus from "./Versus";

/** How each plan holds up on the same many days of breakdowns, late farms and rain. */
export default function Fragility({ plans }: { plans: Record<Method, Plan> }) {
  const days = plans.optimised.risk.days.toLocaleString("en-IN");
  const each = tonnesPerBale(Math.max(...METHOD_KEYS.map((key) => plans[key].risk.average_t)));
  const bales = METHOD_KEYS.map((key) => plans[key].risk.average_t / each);
  return (
    <>
      <p className="result">
        With breakdowns, late farms and rain, our plan leaves {plans.optimised.risk.average_t.toFixed(1)} t on an average day. Deadline first
        leaves {plans.deadline.risk.average_t.toFixed(1)} t and manual {plans.manual.risk.average_t.toFixed(1)} t.
      </p>
      <SceneRow
        of="storm"
        shape={bales.join()}
        live={{ bales }}
        stands={METHOD_KEYS.map((key) => ({ key, name: METHODS[key], big: `${plans[key].risk.average_t.toFixed(1)} t`, lines: ["left on average, over 1,000 days"] }))}
      />
      <p className="note key">{baleKey(each)}</p>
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
        This is with nobody replanning. Assumed chances: each truck breaks down on 10% of days, each farm is not ready for its first block 10% of the time, and rain
        stops a block 5% of the time. Every plan faces the same days. A repair on the Truck breakdown tab would recover some of this.
      </p>
    </>
  );
}

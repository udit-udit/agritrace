import type { CSSProperties } from "react";
import { SceneRow } from "./Scene";
import { METHOD_KEYS, METHODS, type Method, type Plan, type Village } from "./api";

const worst = (rows: Village[]) => Math.min(...rows.map((row) => row.share_pct));

/** How much of each village's straw is collected, and what a fairer plan would cost. */
export default function Fairness({ plans, fair, method }: { plans: Record<Method, Plan>; fair: Plan; method: Method }) {
  const best = plans.optimised;
  const before = worst(best.villages);
  const after = worst(fair.villages);
  const extraKm = fair.travel_km - best.travel_km;
  const columns: [string, Plan][] = [...METHOD_KEYS.map((key): [string, Plan] => [METHODS[key], plans[key]]), ["Fair", fair]];

  return (
    <>
      <p>
        {before === 100 ? (
          "The optimised plan already collects everything every village asked for."
        ) : after > before ? (
          <>
            The worst served village gets <b>{before}%</b> in the optimised plan and <b>{after}%</b> in the fair one, for{" "}
            {extraKm >= 0 ? `${extraKm.toFixed(0)} km more` : `${(-extraKm).toFixed(0)} km less`} driving and{" "}
            {fair.uncollected_t === best.uncollected_t ? "no extra straw left" : `${fair.uncollected_t} t left instead of ${best.uncollected_t} t`}.
          </>
        ) : (
          <>
            The worst served village gets <b>{before}%</b>.{" "}
            {fair.proven_best ? "No plan that leaves as little straw can do better for it." : "We found no fairer plan in the time allowed."}
          </>
        )}
      </p>
      {plans[method].villages.length <= 8 && (
        <SceneRow
          of="huts"
          shape={plans[method].villages.map((v) => v.village).join()}
          live={{ levels: plans[method].villages.map((v) => v.share_pct / 100) }}
          stands={plans[method].villages.map((v) => ({
            key: v.village,
            name: v.village,
            big: `${v.share_pct}%`,
            lines: [`${v.served_t.toFixed(1)} of ${v.asked_t.toFixed(1)} t`],
          }))}
        />
      )}
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th>Village</th>
              <th>Asked</th>
              {columns.map(([name]) => (
                <th key={name}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {best.villages.map((village, n) => (
              <tr key={village.village}>
                <th>{village.village}</th>
                <td>{village.asked_t.toFixed(1)} t</td>
                {columns.map(([name, plan]) => (
                  <td key={name} className={plan.villages[n].share_pct === worst(plan.villages) && worst(plan.villages) < 100 ? "ours" : ""}>
                    <i className="ring" aria-hidden="true" style={{ "--share": `${plan.villages[n].share_pct}%` } as CSSProperties} />{" "}
                    {plan.villages[n].share_pct}%
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Share of the straw each village asked for that is collected. The worst share in each column is in bold. The fair plan raises it
        only after uncollected straw and buyers' orders are as good as they can be.
      </p>
    </>
  );
}

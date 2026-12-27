import { type BuyerResult, type Comparison, METHOD_KEYS, METHODS } from "./api";

function Fill({ label, result, capacity, minimum }: { label: string; result: BuyerResult; capacity: number; minimum: number }) {
  return (
    <div className="fill">
      <span>{label}</span>
      <div className="bar" aria-hidden="true">
        <i className={label === METHODS.optimised ? "ours" : ""} style={{ width: `${result.capacity_used_pct}%` }} />
        {minimum > 0 && <u style={{ left: `${(100 * minimum) / capacity}%` }} />}
      </div>
      <b>
        {result.delivered_t.toFixed(1)} t, {result.capacity_used_pct.toFixed(0)}% full
      </b>
    </div>
  );
}

export default function BuyerView({ day, fair: _fair, ...plans }: Comparison) {
  return (
    <>
      <h2>What each buyer receives</h2>
      <p className="note">The black line on each bar is the buyer's minimum order.</p>
      {day.buyers.map((buyer) => {
        const before = plans.manual.buyers.find((b) => b.id === buyer.id)!;
        const after = plans.optimised.buyers.find((b) => b.id === buyer.id)!;
        return (
          <section className="buyer" key={buyer.id}>
            <h3>{buyer.name}</h3>
            <p>
              {buyer.minimum_t > 0 ? `Needs at least ${buyer.minimum_t} t and` : "Has no minimum order and"} takes up to{" "}
              {buyer.capacity_t} t.
              {buyer.max_moisture_pct !== null && buyer.max_moisture_pct < 100 && ` Straw may hold up to ${buyer.max_moisture_pct}% moisture.`}
            </p>
            {METHOD_KEYS.map((key) => (
              <Fill
                key={key}
                label={METHODS[key]}
                result={plans[key].buyers.find((b) => b.id === buyer.id)!}
                capacity={buyer.capacity_t}
                minimum={buyer.minimum_t}
              />
            ))}
            {before.short_t > 0 && after.short_t === 0 && (
              <p className="good">
                The manual schedule falls {before.short_t.toFixed(1)} t short of this order. The optimised one meets it.
              </p>
            )}
            {after.short_t > 0 && (
              <p role="alert">Warning: this buyer will be {after.short_t.toFixed(1)} t below its minimum order.</p>
            )}
            <div className="scroll">
              <table className="versus">
                <thead>
                  <tr>
                    <th>Optimised arrivals</th>
                    {day.blocks.map((block) => (
                      <th key={block}>Block {block}</th>
                    ))}
                    <th>Travel per tonne</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Tonnes</th>
                    {day.blocks.map((block) => (
                      <td key={block}>{after.arrivals_t[block].toFixed(1)}</td>
                    ))}
                    <td>{after.km_per_tonne === null ? "n/a" : `${after.km_per_tonne.toFixed(2)} km`}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}

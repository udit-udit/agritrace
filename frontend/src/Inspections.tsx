import { BLOCKS, type PickupAsk } from "./PickupForm";

export type Inspection = { field: string; status: "not needed" | "waiting" | "passed" | "failed"; reasons: string[]; tonnes: number; value_inr: number };

type Props = { orders: Inspection[]; requests: PickupAsk[]; onRecord: (field: string, record: Partial<PickupAsk>) => void };

/** The inspector's side: large or doubtful orders stay held until a result is recorded. */
export default function Inspections({ orders, requests, onRecord }: Props) {
  const listed = orders.filter((order) => order.status !== "not needed");
  if (!listed.length) return null;
  return (
    <>
      <h4>Inspections</h4>
      <ul className="inspections">
        {listed.map((order) => {
          const ask = requests.find((r) => r.field === order.field);
          return (
            <li key={order.field}>
              <span>
                <b>Field {order.field}</b>, {order.tonnes.toFixed(1)} t, INR {order.value_inr.toLocaleString("en-IN")}:{" "}
                <b>{order.status === "waiting" ? "held" : order.status}</b>
                {order.reasons.length > 0 && <small>Needed because {order.reasons.join("; ")}.</small>}
              </span>
              <span className="record">
                {order.status !== "passed" && (
                  <button onClick={() => onRecord(order.field, { inspection: "passed", release_until: 4 })}>Record pass</button>
                )}
                {order.status !== "failed" && (
                  <button onClick={() => onRecord(order.field, { inspection: "failed", release_until: undefined })}>Record fail</button>
                )}
                {order.status === "passed" && (
                  <label>
                    Release good to block{" "}
                    <select
                      value={ask?.release_until ?? 4}
                      onChange={(event) => onRecord(order.field, { release_until: Number(event.target.value) })}
                    >
                      {BLOCKS.filter((block) => block >= (ask?.first_block ?? 1)).map((block) => (
                        <option key={block}>{block}</option>
                      ))}
                    </select>
                  </label>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

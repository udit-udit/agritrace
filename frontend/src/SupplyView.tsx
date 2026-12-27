import { shortDate, type Supply } from "./api";

const tonnes = (t: number) => t.toLocaleString("en-IN");

/** The buyer's side: how much straw each stretch of the season frees, against what could be taken. */
export default function SupplyView({ rows, perDay }: { rows: Supply[]; perDay: number }) {
  const over = rows.reduce((sum, row) => sum + Math.max(0, row.likely_t - row.capacity_t), 0);
  return (
    <>
      <h3>Straw coming in against buyer capacity</h3>
      <p>
        Our invented buyers can take {perDay} t a day. In the harvest rush, about <b>{tonnes(over)} t</b> more straw is freed than they
        could take in the same days, so it needs storage, more buyers or a longer collection window.
      </p>
      <div className="scroll">
        <table className="proof">
          <thead>
            <tr>
              <th>Cut by</th>
              <th>Estimated new straw</th>
              <th>Buyers could take</th>
              <th>Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.date}>
                <td>
                  {shortDate(row.date)} <small>{row.days} days</small>
                </td>
                <td>
                  <b>{tonnes(row.likely_t)} t</b>{" "}
                  <small>
                    {tonnes(row.low_t)} to {tonnes(row.high_t)} t
                  </small>
                </td>
                <td>{tonnes(row.capacity_t)} t</td>
                <td>
                  {row.likely_t > row.capacity_t
                    ? `${tonnes(row.likely_t - row.capacity_t)} t too much`
                    : `room for ${tonnes(row.capacity_t - row.likely_t)} t`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Loaded tonnes estimated from field area, for this 5 km square only. A field counts on the first image where it looks cut. Buyers are assumed
        to take straw every day. This table counts every field; the alerts below count only the farmers who sell to us.
      </p>
    </>
  );
}

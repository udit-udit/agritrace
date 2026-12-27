import { useApi } from "./api";
import { baleKey, tonnesPerBale } from "./Compare";
import { Hero, Part } from "./Page";
import { SceneRow } from "./Scene";

type Row = {
  option: string;
  name: string;
  cleared_t: number;
  left_t: number;
  extra_t: number;
  hire_inr: number;
  inr_per_extra_t: number | null;
  proven_best: boolean;
};

const rupees = (n: number) => n.toLocaleString("en-IN");

/** For a district team: is it trucks or balers that are short? */
export default function SupportView({ dayId }: { dayId: string }) {
  const { data, error } = useApi<Row[]>(`/api/days/${dayId}/support`);
  if (error) return <p role="alert">Could not compare the options. {error}.</p>;
  if (!data) return <p role="status">Planning the day four times…</p>;
  const [, truck, baler, both] = data;
  const best = Math.max(...data.map((row) => row.extra_t));

  const each = tonnesPerBale(Math.max(...data.map((row) => row.left_t)));
  const bales = data.map((row) => row.left_t / each);

  return (
    <>
      <Hero
        title="Would one more truck or baler help?"
        intro={<p>For a district team with money for one more machine. Here none of the straw is baled yet, so both trucks and balers can be the shortage.</p>}
      >
      <p className="result">
        {best <= 0
          ? "No extra truck or baler would clear more straw on this day"
          : both.extra_t > truck.extra_t + baler.extra_t
            ? "A truck and a baler together do more than the two apart"
            : truck.extra_t >= baler.extra_t
              ? "Trucks are the shortage on this day"
              : "Balers are the shortage on this day"}
        .
      </p>
      <SceneRow
        of="fields"
        shape={bales.join()}
        live={{ bales }}
        stands={data.map((row) => ({
          key: row.option,
          name: row.name,
          big: `${row.left_t.toFixed(1)} t`,
          lines: ["still left", row.option === "today" ? "no hire cost" : `${row.extra_t.toFixed(1)} t more cleared for INR ${rupees(row.hire_inr)}`],
        }))}
      />
      <p className="key">{baleKey(each)}</p>
      </Hero>
      <Part title="What does each option cost?">
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th>Option</th>
              <th>Straw cleared</th>
              <th>Still left</th>
              <th>Extra</th>
              <th>Hire cost</th>
              <th>Per extra tonne</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.option}>
                <th>{row.name}</th>
                <td className={row.extra_t === best && best > 0 ? "ours" : ""}>{row.cleared_t.toFixed(1)} t</td>
                <td>{row.left_t.toFixed(1)} t</td>
                <td>{row.option === "today" ? "-" : `${row.extra_t.toFixed(1)} t`}</td>
                <td>{row.hire_inr ? `INR ${rupees(row.hire_inr)}` : "-"}</td>
                <td>{row.inr_per_extra_t === null ? "-" : `INR ${rupees(row.inr_per_extra_t)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Here none of the straw is baled yet, so figures differ from the Schedule tab. Two balers bale 4 t an hour each, start 3 hours
        before the first truck and take farms by deadline. A block is 3 hours. Hire prices are invented.
        {data.some((row) => !row.proven_best) && " Some plans are the best found in the time limit, not proven best."}
      </p>
      </Part>
    </>
  );
}

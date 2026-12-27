import { useApi } from "./api";
import { tonnesPerBale } from "./Compare";
import { Hero, Part } from "./Page";
import { SceneRow } from "./Scene";

type Row = {
  option: string;
  name: string;
  cleared_t: number;
  left_t: number;
  extra_t: number;
  hire_inr: number;
  extra_income_inr: number;
  extra_made_inr: number;
  inr_per_extra_t: number | null;
  proven_best: boolean;
};

const rupees = (n: number) => `${n < 0 ? "−" : ""}INR ${Math.abs(n).toLocaleString("en-IN")}`;
const COIN = [100, 250, 500, 1000, 2500, 5000, 10000]; // rupees one drawn coin can stand for

/** For a district team: is it trucks or balers that are short? */
export default function SupportView({ dayId }: { dayId: string }) {
  const { data, error } = useApi<Row[]>(`/api/days/${dayId}/support`);
  if (error) return <p role="alert">Could not compare the options. {error}.</p>;
  if (!data) return <p role="status">Planning the day four times…</p>;
  const [, truck, baler, both] = data;
  const most = Math.max(...data.map((row) => row.extra_t));
  const best = data.reduce((a, b) => (b.extra_made_inr > a.extra_made_inr ? b : a)); // "As today" makes 0, so a loss never wins

  const each = tonnesPerBale(Math.max(...data.map((row) => row.extra_t)) * 2.4); // at most ten bales in a pile
  const bales = data.map((row) => row.extra_t / each);
  const top = Math.max(...data.map((row) => Math.abs(row.extra_made_inr)));
  const coin = COIN.find((inr) => top / inr <= 14) ?? 25000;
  const coins = data.map((row) => row.extra_made_inr / coin);

  return (
    <>
      <Hero
        title="How much more could you make?"
        intro={<p>Hire one more truck, one more baler, or both, for the day. More straw reaches a buyer before the deadline, and that is extra income.</p>}
      >
        <p className="result">
          {best.option === "today"
            ? most > 0
              ? "On this day the hire costs more than the extra straw earns."
              : "On this day an extra machine would not move any more straw."
            : `Best choice: ${best.name.toLowerCase()}. It makes ${rupees(best.extra_made_inr)} more after paying the hire.`}
          {both.extra_t > truck.extra_t + baler.extra_t && " A truck and a baler together do more than the two apart."}
        </p>
        <SceneRow
          of="gains"
          shape={[...bales, ...coins].join()}
          live={{ bales, coins }}
          stands={data.map((row) => ({
            key: row.option,
            name: row.name,
            big: row.option === "today" ? "No change" : `${row.extra_made_inr > 0 ? "+" : ""}${rupees(row.extra_made_inr)}`,
            lines:
              row.option === "today"
                ? [`${row.cleared_t.toFixed(1)} t sold`]
                : [`${row.extra_t.toFixed(1)} t more straw sold`, `earns ${rupees(row.extra_income_inr)}, hire ${rupees(row.hire_inr)}`],
          }))}
        />
        <p className="key">
          One bale is {each} t of extra straw. One coin is {rupees(coin)} made after the hire{coins.some((n) => n < 0) && "; red coins are money lost"}.
        </p>
      </Hero>
      <Part title="Where does the money come from?">
      <div className="scroll">
        <table className="versus">
          <thead>
            <tr>
              <th>Option</th>
              <th>Straw sold</th>
              <th>Extra straw</th>
              <th>Extra income</th>
              <th>Hire</th>
              <th>Made after hire</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.option}>
                <th>{row.name}</th>
                <td>{row.cleared_t.toFixed(1)} t</td>
                <td>{row.option === "today" ? "-" : `${row.extra_t.toFixed(1)} t`}</td>
                <td>{row.option === "today" ? "-" : rupees(row.extra_income_inr)}</td>
                <td>{row.hire_inr ? rupees(row.hire_inr) : "-"}</td>
                <td className={row === best && row.option !== "today" ? "ours" : ""}>{row.option === "today" ? "-" : rupees(row.extra_made_inr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        A tonne leaves the farmer INR 1,100 when sold direct to a plant: INR 2,400 less INR 1,300 of preparation, transport and handling. All
        prices are invented. Here none of the straw is baled yet, so figures differ from the Schedule tab. Two balers bale 4 t an hour each, start 3 hours
        before the first truck and take farms by deadline. A block is 3 hours.
        {data.some((row) => !row.proven_best) && " Some plans are the best found in the time limit, not proven best."}
      </p>
      </Part>
    </>
  );
}

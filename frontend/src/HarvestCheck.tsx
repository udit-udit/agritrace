import { type HarvestCheck as Row, shortDate } from "./api";

const share = (part: number, all: number) => (
  <>
    <b>{Math.round((100 * part) / all)}%</b> <small>{part.toLocaleString("en-IN")} of {all.toLocaleString("en-IN")}</small>
  </>
);

/** How often "maturing" was followed by a harvest, next to what a date alone would guess. */
export default function HarvestCheck({ rows }: { rows: Row[] }) {
  return (
    <>
      <h3>Does "maturing" mean a harvest is coming?</h3>
      <p>
        For each image date we looked at the following images, about two weeks on, to see which fields were cut. A calendar cannot tell
        fields apart, so its guess covers every field still standing.
      </p>
      <div className="scroll">
        <table className="proof">
          <thead>
            <tr>
              <th>Image date</th>
              <th>Looked ahead</th>
              <th>Maturing fields that were cut</th>
              <th>All standing fields that were cut</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.date}>
                <td>{shortDate(row.date)}</td>
                <td>{row.days} days</td>
                <td>{share(row.marked_cut, row.marked)}</td>
                <td>{share(row.standing_cut, row.standing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        The label helps most before the harvest peak. Once nearly every field is being cut, it adds nothing. This is not ground truth:
        "cut" is judged from the same satellite images, with limits chosen after looking at this season.
      </p>
    </>
  );
}

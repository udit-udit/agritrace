export type Row<T> = { label: string; value: (result: T) => number | null; unit: string; places?: number };

type Props<Key extends string, T> = {
  columns: Record<Key, string>; // key and heading, in the order shown
  results: Record<Key, T>;
  rows: Row<T>[];
  ours: Key; // the column to emphasise
};

/** One column per plan, one row per figure. */
export default function Versus<Key extends string, T>({ columns, results, rows, ours }: Props<Key, T>) {
  const keys = Object.keys(columns) as Key[];
  const show = (value: number | null, { unit, places = 1 }: Row<T>) =>
    value === null ? "n/a" : `${value.toFixed(places)}${unit}`;
  return (
    <div className="scroll">
      <table className="versus">
        <thead>
          <tr>
            <td></td>
            {keys.map((key) => (
              <th key={key}>{columns[key]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th>{row.label}</th>
              {keys.map((key) => (
                <td key={key} className={key === ours ? "ours" : ""}>
                  {show(row.value(results[key]), row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

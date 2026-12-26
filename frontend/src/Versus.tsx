import { METHOD_KEYS, METHODS, type Method } from "./api";

export type Row<T> = { label: string; value: (result: T) => number | null; unit: string; places?: number };

/** One column per schedule, one row per figure. */
export default function Versus<T>({ results, rows }: { results: Record<Method, T>; rows: Row<T>[] }) {
  const show = (value: number | null, { unit, places = 1 }: Row<T>) =>
    value === null ? "n/a" : `${value.toFixed(places)}${unit}`;
  return (
    <div className="scroll">
      <table className="versus">
        <thead>
          <tr>
            <td></td>
            {METHOD_KEYS.map((key) => (
              <th key={key}>{METHODS[key]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th>{row.label}</th>
              {METHOD_KEYS.map((key) => (
                <td key={key} className={key === "optimised" ? "ours" : ""}>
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

export type Row = { label: string; manual: number | null; optimised: number | null; unit: string; places?: number };

/** Manual and optimised figures side by side. */
export default function Versus({ rows }: { rows: Row[] }) {
  const show = (value: number | null, { unit, places = 1 }: Row) =>
    value === null ? "n/a" : `${value.toFixed(places)}${unit}`;
  return (
    <table className="versus">
      <thead>
        <tr>
          <th></th>
          <th>Manual</th>
          <th>Optimised</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <th>{row.label}</th>
            <td>{show(row.manual, row)}</td>
            <td className="ours">{show(row.optimised, row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

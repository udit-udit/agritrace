import { type FieldHistory as History, shortDate, STAGES, useApi } from "./api";

const WIDTH = 360;
const HEIGHT = 210;
const LEFT = 34;
const RIGHT = 70;
const TOP = 12;
const BOTTOM = 26;
const LOWEST = -0.4;
const HIGHEST = 1;

const y = (value: number) => TOP + ((HIGHEST - value) / (HIGHEST - LOWEST)) * (HEIGHT - TOP - BOTTOM);
const number = (value: number | null) => (value === null ? "hidden" : value.toFixed(2));

const MEANING = {
  growing: "Still close to the greenest it has been.",
  maturing: "Losing its green, but still standing. Time to ask the farmer about a harvest date.",
  harvested: "No longer green, and dry. Any loose straw needs collecting soon, so ask the farmer.",
  "next crop": "Green again after the harvest, so the pickup window has passed.",
  unknown: "The image is too hazy, or the signs disagree. We do not guess.",
};

export default function FieldHistory({ id, image, onImage }: { id: string; image: number; onImage: (n: number) => void }) {
  const { data, error } = useApi<History>(`/api/crops/fields/${id}`);
  if (error) return <p role="alert">Could not load field {id}. {error}.</p>;
  if (!data) return <p role="status">Loading field {id}…</p>;

  const days = data.history.map((step) => Date.parse(step.date) / 86_400_000);
  const x = (n: number) => LEFT + ((days[n] - days[0]) / (days[days.length - 1] - days[0])) * (WIDTH - LEFT - RIGHT);
  // Hazy readings are drawn as empty dots and never joined to the line.
  const clear = data.history.map((step, n) => ({ ...step, n })).filter((step) => !step.hazy && step.ndvi !== null);
  const line = (key: "ndvi" | "ndmi") => clear.map((step) => `${x(step.n)},${y(step[key]!)}`).join(" ");
  const last = clear[clear.length - 1];
  const now = data.history[image];

  return (
    <>
      <h3>
        Field {data.id}, {data.hectares} ha
      </h3>
      <p>
        <i className="dot" style={{ background: STAGES[now.stage].colour }} /> <b>{STAGES[now.stage].name}</b> on{" "}
        {shortDate(now.date)}. {MEANING[now.stage]}
      </p>
      <p>
        Straw estimate: <b>about {data.straw.likely_t} t</b> ({data.straw.low_t} to {data.straw.high_t} t)
        <small>
          Assumes {data.straw.straw_t_per_ha.join(" to ")} t of straw per hectare, of which a baler picks up{" "}
          {data.straw.recovered_share.map((share) => `${share * 100}%`).join(" to ")}. On a truck it
          weighs about {data.straw.loaded_t} t, with {data.straw.moisture * 100}% water. Only the area comes from the satellite.
        </small>
      </p>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Greenness and moisture of field ${data.id} over the season. The same numbers are in the table below.`}>
        {[0, 0.5, 1].map((value) => (
          <g key={value}>
            <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(value)} y2={y(value)} className="gridline" />
            <text x={LEFT - 6} y={y(value) + 4} textAnchor="end">
              {value}
            </text>
          </g>
        ))}
        {[0, 3, 6, 9].map((n) => (
          <text key={n} x={x(n)} y={HEIGHT - 6} textAnchor="middle">
            {shortDate(data.history[n].date)}
          </text>
        ))}
        <line x1={x(image)} x2={x(image)} y1={TOP} y2={HEIGHT - BOTTOM} className="today" />
        <polyline points={line("ndmi")} className="moisture" />
        <polyline points={line("ndvi")} className="greenness" />
        {data.history.map(
          (step, n) =>
            step.ndvi !== null && (
              <circle
                key={step.date}
                cx={x(n)}
                cy={y(step.ndvi)}
                r={n === image ? 7 : 5}
                fill={step.hazy ? "#fff" : STAGES[step.stage].colour}
                stroke={step.hazy ? STAGES.unknown.colour : "#fff"}
                strokeWidth={2}
              />
            ),
        )}
        <text x={x(last.n) + 12} y={y(last.ndvi!) + 4}>
          Greenness
        </text>
        <text x={x(last.n) + 12} y={y(last.ndmi!) + 4}>
          Moisture
        </text>
        {data.history.map((step, n) => (
          <rect key={step.date} x={x(n) - 9} y={TOP} width={18} height={HEIGHT - TOP - BOTTOM} className="hit" onClick={() => onImage(n)}>
            <title>{`${shortDate(step.date)}: ${STAGES[step.stage].name}, greenness ${number(step.ndvi)}, moisture ${number(step.ndmi)}${step.hazy ? ", hazy" : ""}`}</title>
          </rect>
        ))}
      </svg>
      <details>
        <summary>Show the numbers</summary>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Greenness (NDVI)</th>
              <th>Moisture (NDMI)</th>
              <th>Stage</th>
            </tr>
          </thead>
          <tbody>
            {data.history.map((step) => (
              <tr key={step.date}>
                <td>{shortDate(step.date)}</td>
                <td>{number(step.ndvi)}</td>
                <td>{number(step.ndmi)}</td>
                <td>
                  {STAGES[step.stage].name}
                  {step.hazy && ", hazy"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

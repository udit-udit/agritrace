import { useState } from "react";
import { ACRES_PER_HA } from "./pickups";

/** Read "30.3012, 75.7824", "30.2458° N 75.8421° E" or a pair copied from a map app. */
export function readCoordinates(text: string): { lat: number; lon: number } | null {
  const found = [...text.matchAll(/([-+]?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?/gi)];
  if (found.length !== 2) return null;
  const [lat, lon] = found.map(([, digits, side]) => Number(digits) * (/[SW]/i.test(side ?? "") ? -1 : 1));
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

type Props = { label?: string; action: string; onPlace: (lat: number, lon: number) => void; here?: boolean };

/** Type a place as coordinates, or let the phone give its own. */
export function Coordinates({ label = "Or type its coordinates", action, onPlace, here = true }: Props) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const go = () => {
    const place = readCoordinates(text);
    if (!place) return setProblem("Type two numbers, latitude first, like 30.3012, 75.7824");
    setProblem("");
    onPlace(place.lat, place.lon);
  };
  const locate = () => {
    setProblem("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setText(`${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`);
        onPlace(coords.latitude, coords.longitude);
      },
      () => setProblem("Your location is not available. Type the coordinates instead"),
      { timeout: 8000 },
    );
  };
  return (
    <div className="coordinates">
      <label>
        {label}
        <input
          type="text"
          placeholder="30.3012, 75.7824"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault(); // do not send a form around this box
            go();
          }}
        />
      </label>
      <button type="button" onClick={go}>
        {action}
      </button>
      {here && "geolocation" in navigator && (
        <button type="button" onClick={locate}>
          Use my location
        </button>
      )}
      {problem && <p role="alert">{problem}.</p>}
    </div>
  );
}

/** A field's size in acres or hectares. The value outside is always hectares. */
export function Area({ hectares, onChange, min, max }: { hectares: number; onChange: (hectares: number) => void; min: number; max: number }) {
  const [unit, setUnit] = useState<"acres" | "hectares">("acres");
  const per = unit === "acres" ? ACRES_PER_HA : 1;
  const shown = (value: number) => String(Math.round(value * per * 100) / 100);
  const [text, setText] = useState(() => shown(hectares));
  const [seen, setSeen] = useState(hectares);
  if (seen !== hectares) {
    setSeen(hectares); // changed from outside, for example by choosing another field
    setText(shown(hectares));
  }
  const set = (value: number) => {
    const next = Math.min(max, Math.max(min, value));
    setSeen(next);
    setText(shown(next));
    onChange(next);
  };
  return (
    <div className="area">
      <button type="button" aria-label="Smaller" onClick={() => set(hectares - (unit === "acres" ? 0.5 / ACRES_PER_HA : 0.25))}>
        −
      </button>
      <input
        type="number"
        step="any"
        aria-label={`Size in ${unit}`}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const value = Number(event.target.value) / per;
          if (value >= min && value <= max) {
            setSeen(value);
            onChange(value);
          }
        }}
        onBlur={() => set((Number(text) || hectares * per) / per)}
      />
      <button type="button" aria-label="Larger" onClick={() => set(hectares + (unit === "acres" ? 0.5 / ACRES_PER_HA : 0.25))}>
        +
      </button>
      <select
        aria-label="Unit"
        value={unit}
        onChange={(event) => {
          const next = event.target.value as typeof unit;
          setUnit(next);
          setText(String(Math.round(hectares * (next === "acres" ? ACRES_PER_HA : 1) * 100) / 100));
        }}
      >
        <option>acres</option>
        <option>hectares</option>
      </select>
    </div>
  );
}

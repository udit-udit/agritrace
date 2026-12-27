import { useState } from "react";
import { type CropField, type PickupLimits, shortDate, type Stage, STAGES } from "./api";
import Offers, { type OfferKey } from "./Offers";

export const BLOCKS = [1, 2, 3, 4];
export type PickupAsk = {
  field: string;
  confirmed: boolean;
  first_block: number;
  last_block: number;
  hectares: number;
  inspection?: "passed" | "failed";
  release_until?: number;
  offer: OfferKey;
  clear_by: number;
  baled: boolean;
};

/** Truck loads needed for a field of this size, the same sum the server does. */
export const loadsFor = (hectares: number, limits: PickupLimits) =>
  Math.ceil(Math.round(hectares * limits.loaded_kg_per_ha) / limits.max_load_kg);

type Props = {
  field: CropField;
  stage: Stage;
  date: string;
  asked: boolean;
  room: number; // truck loads still free on the list
  limits: PickupLimits;
  onAsk: (ask: PickupAsk) => void;
};

/** The farmer's side: confirm the harvest and say when a truck may come. */
export default function PickupForm({ field, stage, date, asked, room, limits, onAsk }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  const [first, setFirst] = useState(1);
  const [last, setLast] = useState(4);
  const [area, setArea] = useState(String(field.hectares));
  const [clearBy, setClearBy] = useState(7);
  const [baled, setBaled] = useState(true);
  const [offer, setOffer] = useState<OfferKey | null>(null);
  const loads = loadsFor(Number(area) || field.hectares, limits);

  if (stage !== "maturing" && stage !== "harvested") {
    return (
      <p className="note">
        No pickup can be requested: on {shortDate(date)} this field looks {STAGES[stage].name.toLowerCase()}. Choose a date when it is
        maturing or harvested.
      </p>
    );
  }
  if (asked) return <p className="good">Field {field.id} is on the pickup list below.</p>;
  return (
    <form
      className="pickup"
      onSubmit={(event) => {
        event.preventDefault();
        if (offer)
          onAsk({ field: field.id, confirmed, first_block: first, last_block: last, hectares: Number(area), offer, clear_by: clearBy, baled });
      }}
    >
      <h4>Request a pickup</h4>
      <label className="check">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required />
        The farmer confirms the field is cut and the straw is ready
      </label>
      <label className="check">
        <input type="checkbox" checked={!baled} onChange={(event) => setBaled(!event.target.checked)} />
        The straw still needs raking and baling
      </label>
      <div className="controls">
        <label>
          Area in hectares
          <input
            type="number"
            required
            step="any"
            min={Math.ceil(field.hectares * limits.area_share[0] * 100) / 100}
            max={Math.floor(field.hectares * limits.area_share[1] * 100) / 100}
            value={area}
            onChange={(event) => setArea(event.target.value)}
          />
        </label>
        <label>
          From block
          <select
            value={first}
            onChange={(event) => {
              const block = Number(event.target.value);
              setFirst(block);
              if (block > last) setLast(block);
            }}
          >
            {BLOCKS.map((block) => (
              <option key={block}>{block}</option>
            ))}
          </select>
        </label>
        <label>
          To block
          <select value={last} onChange={(event) => setLast(Number(event.target.value))}>
            {BLOCKS.filter((block) => block >= first).map((block) => (
              <option key={block}>{block}</option>
            ))}
          </select>
        </label>
      </div>
      <Offers hectares={Number(area) > 0 ? Number(area) : field.hectares} clearBy={clearBy} onClearBy={setClearBy} chosen={offer} onChoose={setOffer} />
      <button type="submit" disabled={loads > room}>
        Add pickup request
      </button>
      {loads > room && (
        <p role="alert">
          The pickup list is too full for this field. It needs {loads} truck {loads === 1 ? "load" : "loads"} and there is room for{" "}
          {room}. Remove a field below first.
        </p>
      )}
      <small>The satellite outline is {field.hectares} ha. Change the area if the farmer knows better. </small>
      <small>A practice request. Nothing is booked or paid.</small>
    </form>
  );
}

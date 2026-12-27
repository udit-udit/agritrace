import { useState } from "react";
import { type CropField, shortDate, type Stage, STAGES } from "./api";

export const BLOCKS = [1, 2, 3, 4];
export type PickupAsk = { field: string; confirmed: boolean; first_block: number; last_block: number };

type Props = {
  field: CropField;
  stage: Stage;
  date: string;
  asked: boolean;
  room: number; // truck loads still free on the list
  onAsk: (ask: PickupAsk) => void;
};

/** The farmer's side: confirm the harvest and say when a truck may come. */
export default function PickupForm({ field, stage, date, asked, room, onAsk }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  const [first, setFirst] = useState(1);
  const [last, setLast] = useState(4);

  if (stage !== "maturing" && stage !== "harvested") {
    return (
      <p className="note">
        No pickup can be requested: on {shortDate(date)} this field looks {STAGES[stage].name.toLowerCase()}. Choose a date when it is
        maturing or harvested.
      </p>
    );
  }
  if (asked) return <p className="good">Field {field.id} is on the pickup list below.</p>;
  if (field.loads > room) {
    return (
      <p className="note">
        The pickup list is too full for this field. It needs {field.loads} truck {field.loads === 1 ? "load" : "loads"} and there is room
        for {room}. Remove a field below first.
      </p>
    );
  }

  return (
    <form
      className="pickup"
      onSubmit={(event) => {
        event.preventDefault();
        onAsk({ field: field.id, confirmed, first_block: first, last_block: last });
      }}
    >
      <h4>Request a pickup</h4>
      <label className="check">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} required />
        The farmer confirms the field is cut and the straw is ready
      </label>
      <div className="controls">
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
        <button type="submit">Add pickup request</button>
      </div>
      <small>A practice request. Nothing is booked or paid.</small>
    </form>
  );
}

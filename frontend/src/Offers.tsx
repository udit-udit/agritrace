import { useState } from "react";
import { useApi } from "./api";

export type OfferKey = "direct" | "bank" | "local";
export const OFFER_NAMES: Record<OfferKey, string> = {
  direct: "Direct to a plant",
  bank: "Through the straw bank",
  local: "Local pickup",
};

type Offer = {
  offer: OfferKey;
  name: string;
  price: number;
  preparation: number;
  transport: number;
  handling: number;
  net_per_t: number;
  net_inr: number;
  cleared_day: number;
  paid_day: number;
  problem: string | null;
};

const WEIGHTS = { money: "More money", clear: "Field clear sooner", paid: "Paid sooner" };
const rupees = (n: number) => n.toLocaleString("en-IN");

type Props = {
  hectares: number;
  clearBy: number;
  onClearBy: (day: number) => void;
  chosen: OfferKey | null;
  onChoose: (offer: OfferKey | null) => void;
};

/** What each way of selling leaves the farmer. The order follows their priorities; the choice is theirs. */
export default function Offers({ hectares, clearBy, onClearBy, chosen, onChoose }: Props) {
  const [weights, setWeights] = useState({ money: 1, clear: 1, paid: 1 });
  const query = new URLSearchParams({
    hectares: String(hectares),
    clear_by: String(clearBy),
    money: String(weights.money),
    clear: String(weights.clear),
    paid: String(weights.paid),
  });
  const { data, error } = useApi<Offer[]>(`/api/pickups/offers?${query}`);

  return (
    <fieldset className="offers">
      <legend>How should the straw be sold?</legend>
      <div className="controls">
        <label>
          Field must be clear by day
          <select
            value={clearBy}
            onChange={(event) => {
              onClearBy(Number(event.target.value));
              onChoose(null); // the old choice may now be too slow, so ask again
            }}
          >
            {[1, 2, 3, 4, 5, 7, 10, 14].map((day) => (
              <option key={day}>{day}</option>
            ))}
          </select>
        </label>
        {(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((key) => (
          <label key={key}>
            {WEIGHTS[key]}
            <select value={weights[key]} onChange={(event) => setWeights({ ...weights, [key]: Number(event.target.value) })}>
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {error ? (
        <p role="alert">Could not load the offers. {error}.</p>
      ) : !data ? (
        <p role="status">Comparing offers…</p>
      ) : (
        <ul>
          {data.map((offer) => (
            <li key={offer.offer}>
              <label className="check">
                <input
                  type="radio"
                  name="offer"
                  required
                  disabled={offer.problem !== null}
                  checked={chosen === offer.offer}
                  onChange={() => onChoose(offer.offer)}
                />
                <span>
                  <b>{offer.name}</b>: INR {rupees(offer.net_inr)}
                  <small>
                    {rupees(offer.price)} a tonne, less {rupees(offer.preparation)} preparation, {rupees(offer.transport)} transport and{" "}
                    {rupees(offer.handling)} handling. Field clear on day {offer.cleared_day}, money on day {offer.paid_day}.
                  </small>
                  {offer.problem && <small className="late">Not possible: {offer.problem}.</small>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <small>Mock prices. A weight of 0 ignores that point.</small>
    </fieldset>
  );
}

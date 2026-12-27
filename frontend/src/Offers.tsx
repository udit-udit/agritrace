import { useState } from "react";
import { useApi } from "./api";
import { Switch } from "./Page";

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
type Wish = "even" | "money" | "clear" | "paid";

const rupees = (n: number) => n.toLocaleString("en-IN");
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

type Props = { hectares: number; clearBy: number; chosen: OfferKey | null; onChoose: (offer: OfferKey) => void };

/** What each way of selling leaves the farmer. The order follows what they care about; the choice is theirs. */
export default function Offers({ hectares, clearBy, chosen, onChoose }: Props) {
  const [wish, setWish] = useState<Wish>("even");
  const weight = (measure: Wish) => String(wish === measure ? 5 : 1);
  const query = new URLSearchParams({ hectares: String(hectares), clear_by: String(clearBy), money: weight("money"), clear: weight("clear"), paid: weight("paid") });
  const { data, error } = useApi<Offer[]>(`/api/pickups/offers?${query}`);

  return (
    <>
      <p>What matters most to you?</p>
      <Switch<Wish>
        label="What matters most"
        options={[
          ["even", "A bit of everything"],
          ["money", "More money"],
          ["clear", "Field clear sooner"],
          ["paid", "Paid sooner"],
        ]}
        value={wish}
        onChange={setWish}
      />
      {error ? (
        <p role="alert">Could not load the offers. {error}.</p>
      ) : !data ? (
        <p role="status">Comparing offers…</p>
      ) : (
        <div className="choices">
          {data.map((offer, n) => (
            <button type="button" key={offer.offer} className="choice" disabled={offer.problem !== null} aria-pressed={chosen === offer.offer} onClick={() => onChoose(offer.offer)}>
              {n === 0 && !offer.problem && <span className="badge">Best match</span>}
              <span className="name">{offer.name}</span>
              <b>INR {rupees(offer.net_inr)}</b>
              <span>in your pocket</span>
              <small>
                Field clear in {days(offer.cleared_day)}, paid in {days(offer.paid_day)}
              </small>
              <small>
                INR {rupees(offer.price)} a tonne less {rupees(offer.preparation + offer.transport + offer.handling)} of costs
              </small>
              {offer.problem && <small className="short">Not possible: {offer.problem}</small>}
            </button>
          ))}
        </div>
      )}
      <p className="note">Mock prices. The costs are preparation, transport and handling.</p>
    </>
  );
}

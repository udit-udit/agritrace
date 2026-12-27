import { type Crops } from "./api";
import { OFFER_NAMES } from "./Offers";
import { type PickupAsk } from "./PickupForm";

export type PickupList = { date: string; requests: PickupAsk[] };
const SAVED = "agritrace-pickups";
const EMPTY: PickupList = { date: "", requests: [] };

/** The list kept in this browser, if it still fits the images and fields the server has now. */
export function savedList(crops: Crops): PickupList {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED) ?? "null") as PickupList;
    const fields = new Set(crops.fields.map((f) => f.id));
    const usable =
      crops.images.some((image) => image.date === list.date) &&
      list.requests.every((ask) => fields.has(ask.field) && ask.offer in OFFER_NAMES);
    return usable ? list : EMPTY;
  } catch {
    return EMPTY; // nothing saved yet, or something we cannot read
  }
}

/** The saved list without checking it against the map; the server still checks every request. */
export function rawList(): PickupList {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED) ?? "null") as PickupList;
    return typeof list?.date === "string" && Array.isArray(list.requests) ? list : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function keepList(list: PickupList) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(list));
  } catch {
    // Private windows may refuse. The page still works, it just forgets.
  }
}

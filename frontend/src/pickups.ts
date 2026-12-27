import { useEffect, useState } from "react";
import type { Day, PickupLimits, Trip } from "./api";
import type { Busy } from "./balers";
import type { Inspection } from "./Inspections";
import type { OfferKey } from "./Offers";

export const BLOCKS = [1, 2, 3, 4];
/** The four truck blocks as times of day, with the first assumed to start at 6 in the morning (backend/app/weather.py). */
const CLOCK = ["6 am", "9 am", "noon", "3 pm", "6 pm"];
export const when = (first: number, last = first) => `${CLOCK[first - 1]} to ${CLOCK[last]}`;
export const PARTS_OF_DAY: Record<number, string> = { 1: "Early morning", 2: "Late morning", 3: "Afternoon", 4: "Late afternoon" };
export const ACRES_PER_HA = 2.471;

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

export type PickupResult = {
  day: Day;
  plan: { trips: (Trip & { held: boolean })[]; collected_t: number; held_t: number; uncollected_t: number; travel_km: number };
  inspections: Inspection[];
  bookings: { field: string; baler: number; blocks: number[]; past_day: boolean }[];
  left: { lot: string; tonnes: number; reason: string }[];
  local: { lot: string; tonnes: number; held: boolean }[];
  bank: { capacity_t: number; blocks: { block: number; in_t: number; out_t: number; fullest_t: number; stock_t: number }[] } | null;
};

/** Truck loads needed for a field of this size, the same sum the server does. */
export const loadsFor = (hectares: number, limits: PickupLimits) =>
  Math.ceil(Math.round(hectares * limits.loaded_kg_per_ha) / limits.max_load_kg);

/** Send JSON to the Python API and give back its answer, or its own words for what is wrong. */
export async function post<T>(path: string, body: string, signal?: AbortSignal): Promise<T> {
  const reply = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body, signal });
  const json = await reply.json().catch(() => null);
  if (reply.ok) return json;
  const detail = json?.detail;
  if (typeof detail === "string") throw new Error(detail);
  if (Array.isArray(detail)) throw new Error(`${detail[0].loc.slice(1).join(" ")}: ${detail[0].msg}`);
  throw new Error(`The server answered ${reply.status}`);
}

/** The answer to a posted question, asked again when the question changes. A null question is not asked. */
export function usePost<T>(path: string, body: string | null): { data?: T; error?: string } {
  const [answer, setAnswer] = useState<{ asked: string | null; data?: T; error?: string }>({ asked: null });
  const asked = body === null ? null : path + body;
  useEffect(() => {
    if (body === null) return;
    const request = new AbortController();
    post<T>(path, body, request.signal)
      .then((data) => setAnswer({ asked, data }))
      .catch((problem: Error) => !request.signal.aborted && setAnswer({ asked, error: problem.message }));
    return () => request.abort();
  }, [path, body, asked]);
  return answer.asked === asked ? answer : {};
}

/** Trucks, times and buyers for a list of requests. Nothing is booked. */
export const pickupBody = (date: string, requests: PickupAsk[], busy: Busy) => JSON.stringify({ date, requests, baler_busy: busy });
export const usePickupPlan = (body: string | null) => usePost<PickupResult>("/api/pickups/plan", body);

/** Something kept in this browser. A private window may refuse; the page still works, it just forgets. */
export function useKept<T>(name: string, start: T, usable: (value: unknown) => boolean): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(name) ?? "null");
      return usable(kept) ? kept : start;
    } catch {
      return start;
    }
  });
  return [
    value,
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(name, JSON.stringify(next));
      } catch {
        // see above
      }
    },
  ];
}

import { useEffect, useState } from "react";

// These types mirror the JSON built in backend/app/main.py.
export type Place = { lat: number; lon: number };
export type Trip = { block: number; truck: string; lot: string; buyer: string; tonnes: number; km: number };

export type BuyerResult = {
  id: string;
  delivered_t: number;
  capacity_used_pct: number;
  short_t: number;
  km_per_tonne: number | null;
  arrivals_t: Record<string, number>;
};

export type Plan = {
  method: string;
  proven_best: boolean;
  collected_t: number;
  uncollected_t: number;
  travel_km: number;
  km_per_tonne: number | null;
  buyers: BuyerResult[];
  uncollected_lots: string[];
  villages: Village[];
  risk: { days: number; average_t: number; worst_fifth_t: number; hurt_pct: number };
  trips: Trip[];
};

export type Village = { village: string; asked_t: number; served_t: number; share_pct: number };

export type Lot = {
  id: string;
  village: string;
  tonnes: number;
  first_block: number;
  last_block: number;
  moisture_pct: number | null;
  place: Place | null;
};

export type Day = {
  name: string;
  blocks: number[];
  yard: Place | null;
  lots: Lot[];
  trucks: { id: string; capacity_t: number }[];
  buyers: { id: string; name: string; capacity_t: number; minimum_t: number; max_moisture_pct: number | null; place: Place | null }[];
};

/** The three schedules, in the order they are shown. */
export const METHODS = { manual: "Manual", deadline: "Deadline first", optimised: "Optimised" };
export type Method = keyof typeof METHODS;
export const METHOD_KEYS = Object.keys(METHODS) as Method[];

export type Comparison = { day: Day; fair: Plan } & Record<Method, Plan>;

export type Breakdown = {
  truck: string;
  block: number;
  day: Day;
  morning: Plan;
  do_nothing: Plan;
  repaired: Plan;
  trips_lost: number;
  promised: number;
  kept: number;
  changes: { lot: string; before: Trip | null; after: Trip | null }[];
};

export type BenchmarkMethod = {
  mean_missed_t: number;
  missed_share_pct: number;
  nothing_missed_days: number;
  mean_travel_km: number;
  km_per_tonne: number;
  buyer_orders_met_pct: number;
  buyer_capacity_used_pct: number;
};

export type Gain = {
  mean_t: number;
  mean_95_range_t: [number, number];
  days_less_missed: number;
  days_equal_missed: number;
  days_more_missed: number;
};

export type Benchmark = Record<Method, BenchmarkMethod> & {
  days: number;
  lots: number;
  gain_over_manual: Gain;
  gain_over_deadline: Gain;
  days_proven_best: number;
  per_day: { seed: number; manual_t: number; optimised_t: number }[];
};

export type RepairRule = {
  mean_missed_t: number;
  mean_saved_t: number;
  mean_saved_95_range_t: [number, number];
  recovery_pct: number;
  days_better: number;
  days_equal: number;
  days_worse: number;
  mean_extra_km: number;
  orders_met_pct: number;
};

export type BreakdownTest = {
  days: number;
  morning_mean_missed_t: number;
  nothing: { mean_missed_t: number; orders_met_pct: number };
  most_straw: RepairRule;
  keep_farms: RepairRule;
  most_straw_dropped_pct: number;
  days_proven_best: number;
};

/** Stages in season order. The colours stay apart for colour-blind readers. */
export const STAGES = {
  growing: { name: "Growing", colour: "#1b7f3b" },
  maturing: { name: "Maturing", colour: "#eda100" },
  harvested: { name: "Harvested", colour: "#b5367a" },
  "next crop": { name: "Next crop", colour: "#2a78d6" },
  unknown: { name: "Unknown", colour: "#8a9490" },
};
export type Stage = keyof typeof STAGES;
export const STAGE_KEYS = Object.keys(STAGES) as Stage[];

export type CropField = { id: string; hectares: number; outline: [number, number][]; stages: Stage[] };
export type CropImage = { date: string; photo: string; hazy: boolean; hectares: Record<Stage, number> };
export type HarvestCheck = { date: string; days: number; marked: number; marked_cut: number; standing: number; standing_cut: number };
export type Supply = { date: string; days: number; low_t: number; likely_t: number; high_t: number; capacity_t: number };
export type PickupLimits = { max_loads: number; max_load_kg: number; loaded_kg_per_ha: number; area_share: [number, number] };
export type Crops = {
  source: string;
  corners: [[number, number], [number, number]];
  images: CropImage[];
  pickup_limits: PickupLimits;
  harvest_check: HarvestCheck[];
  supply: Supply[];
  buyer_t_per_day: number;
  fields: CropField[];
};
export type FieldHistory = {
  id: string;
  hectares: number;
  straw: { low_t: number; likely_t: number; high_t: number; loaded_t: number; moisture: number; straw_t_per_ha: [number, number]; recovered_share: [number, number] };
  history: { date: string; hazy: boolean; ndvi: number | null; ndmi: number | null; stage: Stage }[];
};

export const shortDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

type Loaded<T> = { data?: T; error?: string };

/** "Sunam S01", but just "Farm A" when the name already ends with the id. */
export const lotName = (lot: Lot) => (lot.village.endsWith(` ${lot.id}`) ? lot.village : `${lot.village} ${lot.id}`);

/** A buyer's name without the "(simulated)" the page already says at the top. */
export const buyerName = (day: Day, id: string) => (day.buyers.find((buyer) => buyer.id === id)?.name ?? id).replace(" (simulated)", "");

/** One colour per truck, the same on the map and in the timetable. */
export const TRUCK_COLOURS = ["#1f6fb2", "#b3541e", "#7a3e9d", "#2b7a4b", "#6b6b00"];
export const truckColour = (day: Day, id: string) => TRUCK_COLOURS[Math.max(0, day.trucks.findIndex((truck) => truck.id === id)) % TRUCK_COLOURS.length];

/** Fetch JSON from the Python API, and ignore replies that arrive too late. */
export function useApi<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { path: string | null }>({ path });
  useEffect(() => {
    if (path === null) return; // nothing to ask yet
    const request = new AbortController();
    fetch(path, { signal: request.signal })
      .then(async (reply) => {
        if (!reply.ok) throw new Error(`The server answered ${reply.status}`);
        setState({ path, data: await reply.json() });
      })
      .catch((problem: Error) => {
        if (!request.signal.aborted) setState({ path, error: problem.message });
      });
    return () => request.abort();
  }, [path]);
  return state.path === path ? state : {};
}

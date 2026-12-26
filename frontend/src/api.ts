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
  trips: Trip[];
};

export type Lot = {
  id: string;
  village: string;
  tonnes: number;
  first_block: number;
  last_block: number;
  place: Place | null;
};

export type Day = {
  name: string;
  blocks: number[];
  yard: Place | null;
  lots: Lot[];
  trucks: { id: string; capacity_t: number }[];
  buyers: { id: string; name: string; capacity_t: number; minimum_t: number; place: Place | null }[];
};

/** The three schedules, in the order they are shown. */
export const METHODS = { manual: "Manual", deadline: "Deadline first", optimised: "Optimised" };
export type Method = keyof typeof METHODS;
export const METHOD_KEYS = Object.keys(METHODS) as Method[];

export type Comparison = { day: Day } & Record<Method, Plan>;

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

type Loaded<T> = { data?: T; error?: string };

/** "Sunam S01", but just "Farm A" when the name already ends with the id. */
export const lotName = (lot: Lot) => (lot.village.endsWith(` ${lot.id}`) ? lot.village : `${lot.village} ${lot.id}`);

/** Fetch JSON from the Python API, and ignore replies that arrive too late. */
export function useApi<T>(path: string): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { path: string }>({ path });
  useEffect(() => {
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

/** Room each kind of scene needs, in 3D units: the width of one column, the height, and the point the camera looks at. */
export const SIZES = {
  fields: { gap: 3.7, need: 2.75, look: 0.05 },
  storm: { gap: 3.7, need: 4.4, look: 1 },
  silos: { gap: 2.7, need: 3.05, look: 0.5 },
  sky: { gap: 2.7, need: 3.7, look: 0.85 },
  gains: { gap: 3.4, need: 3.2, look: 0.35 },
  huts: { gap: 2.7, need: 3.05, look: 0.5 },
  trucks: { gap: 3.7, need: 2.9, look: 0.2 },
  balers: { gap: 6.4, need: 3.5, look: 0.1 },
  days: { gap: 6.6, need: 4.7, look: 0.5 },
  slab: { gap: 6.6, need: 4.3, look: 0.55 },
  menu: { gap: 4.4, need: 2.7, look: 0.2 },
};
export type SceneName = keyof typeof SIZES;

/** What a scene is told while it runs. Each scene uses only its own part. */
export type Live = {
  chosen?: number;
  pointed?: number | null;
  bales?: number[]; // fields and storm: bales on each field
  weather?: ("sun" | "cloud" | "rain" | "storm")[]; // sky: one for each day
  roofs?: boolean[]; // sky: straw has been ordered into the store that day
  coins?: number[]; // gains: coins won, or lost when below zero
  levels?: number[]; // silos and huts: 0 to 1
  marks?: (number | null)[]; // silos: the minimum order, 0 to 1
  trucks?: { colour: string; size: number; loads: number; broken?: boolean }[];
  blocks?: ("free" | "booked" | "own")[][]; // balers: each baler's day
  values?: number[]; // days: one bar each
  onPoint?: (index: number | null) => void; // days: the bar under the pointer
  photo?: string; // slab: the satellite image
};

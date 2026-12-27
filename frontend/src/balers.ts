/** (baler, block) pairs the machine owner keeps for their own work, saved in this browser. */
export type Busy = [number, number][];
const SAVED = "agritrace-balers";
export const BALERS = [1, 2]; // the same two as backend/app/baling.py

export function savedBusy(): Busy {
  try {
    const pairs = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
    return pairs.filter(([baler, block]: [number, number]) => BALERS.includes(baler) && [1, 2, 3, 4].includes(block));
  } catch {
    return [];
  }
}

export function keepBusy(busy: Busy) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(busy));
  } catch {
    // Private windows may refuse. The page still works, it just forgets.
  }
}

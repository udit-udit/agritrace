import { useState } from "react";
import type { Benchmark } from "./api";
import { Hero } from "./Page";
import { Scene } from "./Scene";

/** Every tested day as one bar, from the smallest gain to the largest. */
export default function BenchmarkHero({ data }: { data: Benchmark }) {
  const [pointed, setPointed] = useState<number | null>(null);
  const [sorted] = useState(() => [...data.per_day].sort((a, b) => a.manual_t - a.optimised_t - (b.manual_t - b.optimised_t)));
  const day = pointed === null ? undefined : sorted[pointed];
  return (
    <Hero
      title={`Not one lucky day: ${data.days} of them`}
      intro={
        <p>
          All three schedules ran on the same {data.days} random days with {data.lots.toLocaleString("en-IN")} loads. Our plan left less straw
          than the manual one on {data.gain_over_manual.days_less_missed} days, the same on {data.gain_over_manual.days_equal_missed} and more on{" "}
          {data.gain_over_manual.days_more_missed === 0 ? "none" : data.gain_over_manual.days_more_missed}.
        </p>
      }
    >
      <Scene of="days" shape={String(sorted.length)} live={{ values: sorted.map((row) => row.manual_t - row.optimised_t), pointed, onPoint: setPointed }} />
      <p className="key" aria-live="off">
        {day ? (
          <>
            <b>Day {day.seed}</b>: manual left {day.manual_t.toFixed(1)} t, our plan {day.optimised_t.toFixed(1)} t, so{" "}
            <b>{(day.manual_t - day.optimised_t).toFixed(1)} t more collected</b>.
          </>
        ) : (
          "Each bar is one day, as tall as the extra straw our plan collected, with the best days in the middle. Point at a bar to see that day."
        )}
      </p>
    </Hero>
  );
}

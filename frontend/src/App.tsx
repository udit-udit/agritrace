import { useEffect, useState } from "react";
import { type Comparison, useApi } from "./api";
import BalersView from "./BalersView";
import BenchmarkView from "./BenchmarkView";
import BreakdownView from "./BreakdownView";
import BuyerView from "./BuyerView";
import CropView from "./CropView";
import DispatcherView from "./DispatcherView";
import OwnDay from "./OwnDay";
import RainView from "./RainView";
import ScheduleView from "./ScheduleView";
import SupportView from "./SupportView";

const VIEWS = {
  // In the order of the story: the plan, the proof, what can go wrong, then the field side and your own numbers.
  schedule: "Schedule",
  buyers: "Buyers",
  benchmark: "500-day test",
  breakdown: "Truck breakdown",
  rain: "Rain",
  dispatcher: "Dispatcher",
  support: "Extra support",
  crops: "Crop map",
  balers: "Balers",
  own: "Your own day",
};
type View = keyof typeof VIEWS;

/** The tab named in the address, as in /#crops, so each one can be linked and survives a refresh. */
const fromAddress = (): View => {
  const name = window.location.hash.slice(1);
  return Object.hasOwn(VIEWS, name) ? (name as View) : "schedule";
};

export default function App() {
  const [view, setView] = useState<View>(fromAddress);
  useEffect(() => {
    const follow = () => setView(fromAddress()); // the Back and Forward buttons
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const [dayId, setDayId] = useState("sangrur");
  const days = useApi<{ id: string; name: string }[]>("/api/days");
  const { data, error } = useApi<Comparison>(`/api/days/${dayId}/comparison`);

  return (
    <>
      <header>
        <div>
          <h1>AgriTrace</h1>
          <p>Get straw off the field before the farmer's deadline.</p>
        </div>
        <span className="tag">{view === "crops" ? "Real satellite images" : view === "own" ? "Your numbers" : "Simulated data"}</span>
      </header>
      <nav aria-label="Views">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <button key={key} aria-pressed={view === key} onClick={() => (window.location.hash = key)}>
            {VIEWS[key]}
          </button>
        ))}
        {view !== "benchmark" && view !== "crops" && view !== "own" && view !== "balers" && (
          <label>
            Day{" "}
            <select value={dayId} onChange={(event) => setDayId(event.target.value)}>
              {(days.data ?? [{ id: "sangrur", name: "Sangrur day" }]).map((day) => (
                <option key={day.id} value={day.id}>
                  {day.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </nav>
      <main>
        {view === "benchmark" ? (
          <BenchmarkView />
        ) : view === "crops" ? (
          <CropView />
        ) : view === "balers" ? (
          <BalersView />
        ) : view === "own" ? (
          <OwnDay />
        ) : error ? (
          <p role="alert">Could not load this day. {error}. Is the Python server running?</p>
        ) : !data ? (
          <p role="status">Planning the day…</p>
        ) : view === "schedule" ? (
          <ScheduleView key={dayId} {...data} />
        ) : view === "dispatcher" ? (
          <DispatcherView key={dayId} dayId={dayId} day={data.day} />
        ) : view === "rain" ? (
          <RainView key={dayId} dayId={dayId} />
        ) : view === "support" ? (
          <SupportView dayId={dayId} />
        ) : view === "breakdown" ? (
          <BreakdownView key={dayId} dayId={dayId} day={data.day} />
        ) : (
          <BuyerView {...data} />
        )}
      </main>
    </>
  );
}

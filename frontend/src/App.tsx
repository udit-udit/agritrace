import { lazy, Suspense, useEffect, useState } from "react";
import { type Comparison, useApi } from "./api";
import BalersView from "./BalersView";
import BenchmarkView from "./BenchmarkView";
import BreakdownView from "./BreakdownView";
import BuyerView from "./BuyerView";
import CropView from "./CropView";
import DispatcherView from "./DispatcherView";
import OwnDay from "./OwnDay";
import RainView from "./RainView";
import RequestView from "./RequestView";
import { WithoutIfBroken } from "./Scene";
import ScheduleView from "./ScheduleView";
import SideMenu, { type MenuGroup } from "./SideMenu";
import SupportView from "./SupportView";
import { type Language, LANGUAGES, savedLanguage, speak } from "./translate";

const Stairs = lazy(() => import("./Stairs"));
const ROOM_FOR_STAIRS = "(min-width: 80rem)"; // the same width as .pole in style.css

// In the order of the story: the plan and its proof, what can change, the field side, then your own numbers.
const MENU = [
  {
    title: "The plan",
    items: [
      { key: "schedule", name: "Schedule", hint: "Who collects what, and when" },
      { key: "buyers", name: "Buyers", hint: "What each plant receives" },
      { key: "benchmark", name: "500-day test", hint: "Proof over many days" },
    ],
  },
  {
    title: "When the day changes",
    items: [
      { key: "breakdown", name: "Truck breakdown", hint: "Repair a broken plan" },
      { key: "rain", name: "Rain", hint: "The week ahead, and storage" },
      { key: "dispatcher", name: "Dispatcher", hint: "Put a farm first or lock it" },
      { key: "support", name: "Extra truck or baler", hint: "How much more it earns" },
    ],
  },
  {
    title: "In the field",
    items: [
      { key: "request", name: "Request a pickup", hint: "For farmers, in four steps" },
      { key: "crops", name: "Crop map", hint: "Harvest seen from space" },
      { key: "balers", name: "Hire a baler", hint: "Prices, places and free times" },
    ],
  },
  { title: "Try it", items: [{ key: "own", name: "Your own day", hint: "Plan your farms and trucks" }] },
] as const;
type View = (typeof MENU)[number]["items"][number]["key"];
const NAMES = new Map<string, string>(MENU.flatMap((group) => group.items.map((item) => [item.key, item.name] as const)));

/** The tab named in the address, as in /#crops, so each one can be linked and survives a refresh. */
const fromAddress = (): View => {
  const name = window.location.hash.slice(1);
  return NAMES.has(name) ? (name as View) : "schedule";
};

const FIRST_DAY = "moisture"; // four plants with different limits, the fullest example

export default function App() {
  const [view, setView] = useState<View>(fromAddress);
  useEffect(() => {
    // Choosing a tab, or the Back and Forward buttons
    const follow = () => {
      setView(fromAddress());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const [dayId, setDayId] = useState(FIRST_DAY);
  const [roomy, setRoomy] = useState(() => window.matchMedia(ROOM_FOR_STAIRS).matches);
  useEffect(() => {
    const wide = window.matchMedia(ROOM_FOR_STAIRS);
    const follow = () => setRoomy(wide.matches);
    wide.addEventListener("change", follow);
    return () => wide.removeEventListener("change", follow);
  }, []);
  const [language, setLanguage] = useState<Language>(savedLanguage);
  useEffect(() => void speak(language), [language]);
  const days = useApi<{ id: string; name: string }[]>("/api/days");
  const { data, error } = useApi<Comparison>(`/api/days/${dayId}/comparison`);

  return (
    <>
      <header>
        <SideMenu groups={MENU as unknown as MenuGroup<View>[]} view={view} onChoose={(key) => (window.location.hash = key)} />
        <h1>
          <a
            href="#schedule"
            aria-label="AgriTrace, first page"
            onClick={() => {
              setDayId(FIRST_DAY);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="16" />
              <path d="M18 18c0-3 4-3 4 .5s-4.500 5.500-8 3-3.500-9 1-11 11 1 11.500 6.500-4 11-10 11.500" />
            </svg>
            AgriTrace
          </a>
        </h1>
        <p className="sign">{NAMES.get(view)}</p>
        {view !== "benchmark" && view !== "crops" && view !== "own" && view !== "balers" && view !== "request" && (
          <label className="day">
            <span>Example day</span>
            <select value={dayId} onChange={(event) => setDayId(event.target.value)}>
              {(days.data ?? [{ id: FIRST_DAY, name: "Four plants, moisture limits" }]).map((day) => (
                <option key={day.id} value={day.id}>
                  {day.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="day language">
          <span>Language</span>
          <select value={language} translate="no" onChange={(event) => setLanguage(event.target.value as Language)}>
            {Object.entries(LANGUAGES).map(([key, name]) => (
              <option key={key} value={key} lang={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <span className="tag">{view === "crops" ? "Real satellite images" : view === "own" ? "Your numbers" : "Simulated data"}</span>
      </header>
      <main key={view}>
        {view === "benchmark" ? (
          <BenchmarkView />
        ) : view === "crops" ? (
          <CropView />
        ) : view === "request" ? (
          <RequestView />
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
          <RainView key={dayId} dayId={dayId} day={data.day} />
        ) : view === "support" ? (
          <SupportView dayId={dayId} />
        ) : view === "breakdown" ? (
          <BreakdownView key={dayId} dayId={dayId} day={data.day} morning={data.optimised} />
        ) : (
          <BuyerView {...data} />
        )}
      </main>
      {roomy && (
        <div className="pole" aria-hidden="true">
          <WithoutIfBroken>
            <Suspense fallback={null}>
              <Stairs />
            </Suspense>
          </WithoutIfBroken>
        </div>
      )}
    </>
  );
}

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type Day, type Method, METHOD_KEYS, METHODS, type Plan } from "./api";
import TruckIcon from "./TruckIcon";

const STEP_MS = 1500;
const COLOURS: Record<Method, string> = { manual: "#8a9490", deadline: "#b9772a", optimised: "#1d5c4d" };

/** The three plans side by side through the day: each truck stands at the straw its plan has collected so far. */
export default function Race({ day, plans }: { day: Day; plans: Record<Method, Plan> }) {
  const [step, setStep] = useState(0); // blocks finished
  const [running, setRunning] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const all = day.lots.reduce((sum, lot) => sum + lot.tonnes, 0);
  const last = day.blocks.length;
  const soFar = (method: Method) => plans[method].trips.filter((trip) => day.blocks.indexOf(trip.block) < step).reduce((sum, trip) => sum + trip.tonnes, 0);

  // Start by itself the first time it is seen.
  useEffect(() => {
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setRunning(true);
        seen.disconnect();
      },
      { threshold: 0.6 },
    );
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    if (!running) return;
    if (step >= last) return setRunning(false);
    const timer = setTimeout(() => setStep(step + 1), step === 0 ? 400 : STEP_MS);
    return () => clearTimeout(timer);
  }, [running, step, last]);

  return (
    <div className="race" ref={box}>
      <ol>
        {METHOD_KEYS.map((key) => (
          <li key={key}>
            <b>{METHODS[key]}</b>
            <div className="lane" style={{ "--at": soFar(key) / all } as CSSProperties}>
              <i className="trail" />
              <span>
                <TruckIcon colour={COLOURS[key]} loaded={step > 0} />
              </span>
            </div>
            <span className="far">{soFar(key).toFixed(1)} t</span>
          </li>
        ))}
      </ol>
      <p className="race-foot">
        <button
          className="main"
          disabled={running}
          onClick={() => {
            setStep(0);
            setRunning(true);
          }}
        >
          Run it again
        </button>
        <span>
          {step === 0 ? "Before the day starts" : step === last ? "End of the day" : `After block ${day.blocks[step - 1]}`}. The flag is all {all.toFixed(1)} t.
        </span>
      </p>
    </div>
  );
}

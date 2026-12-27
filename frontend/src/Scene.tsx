import { Component, type CSSProperties, lazy, type ReactNode, Suspense, useState } from "react";
import { type Live, type SceneName, SIZES } from "./sceneSizes";

const Stage3D = lazy(() => import("./Stage3D")); // loaded after the page, because 3D is the heaviest part

/** If the 3D picture cannot load or fails, leave it out: the words around it say the same. */
export class WithoutIfBroken extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

/** A 3D picture that keeps its shape at any width. */
export function Scene({ of, columns = 1, shape = "", live }: { of: SceneName; columns?: number; shape?: string; live: Live }) {
  const { gap, need } = SIZES[of];
  return (
    <div className={`scene scene-${of}`} style={{ aspectRatio: `${gap * columns} / ${need}` }}>
      <WithoutIfBroken>
        <Suspense fallback={null}>
          <Stage3D scene={of} columns={columns} shape={shape} live={live} />
        </Suspense>
      </WithoutIfBroken>
    </div>
  );
}

export type Stand = { key: string; name: string; big?: string; lines: ReactNode[]; pressed?: boolean; onPress?: () => void };

/** A row of things in 3D with the words for each one below it. With onPress, a thing can be chosen. */
export function SceneRow({ of, shape, live, stands }: { of: SceneName; shape?: string; live: Live; stands: Stand[] }) {
  const [pointed, setPointed] = useState<number | null>(null);
  const chosen = stands.findIndex((stand) => stand.pressed);
  return (
    <div className="scroll scene-scroll">
      <div className="scene-row" style={{ "--n": stands.length } as CSSProperties}>
        <Scene of={of} columns={stands.length} shape={shape} live={{ ...live, chosen, pointed }} />
        {stands.map(({ key, name, big, lines, pressed, onPress }, n) => {
          const words = (
            <span className="words">
              <span className="name">{name}</span>
              {big && <b>{big}</b>}
              {lines.map((line, k) => (
                <small key={k}>{line}</small>
              ))}
            </span>
          );
          const place = {
            style: { gridColumn: n + 1 },
            onPointerEnter: () => setPointed(n),
            onPointerLeave: () => setPointed(null),
          };
          return onPress ? (
            <button type="button" key={key} aria-pressed={!!pressed} onClick={onPress} {...place}>
              {words}
            </button>
          ) : (
            <div key={key} className="stand" {...place}>
              {words}
            </div>
          );
        })}
      </div>
    </div>
  );
}

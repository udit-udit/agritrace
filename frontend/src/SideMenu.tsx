import { type CSSProperties, useEffect, useRef, useState } from "react";

import { Scene } from "./Scene";

export type MenuGroup<Key extends string> = { title: string; items: { key: Key; name: string; hint: string }[] };

const EDGE = 28; // px from the left of the window that calls the menu
const WIDTH = 288; // px, the same as .side in style.css
const OPEN_AFTER = 70; // ms, so a pointer only passing by does not open it
const CLOSE_AFTER = 280; // ms, so a small slip does not close it

type Props<Key extends string> = { groups: MenuGroup<Key>[]; view: Key; onChoose: (key: Key) => void };

/** The tabs. They slide in when the pointer nears the left edge and away when it leaves. The button does the same for touch and keyboard. */
export default function SideMenu<Key extends string>({ groups, view, onChoose }: Props<Key>) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(false); // whether the 3D picture has been made
  const [pointed, setPointed] = useState(0);
  const order = groups.flatMap((group) => group.items.map((item) => item.key));
  useEffect(() => {
    const timer = window.setTimeout(() => setSeen(true), 1500); // ready before the menu is first called, after the page itself
    return () => window.clearTimeout(timer);
  }, []);
  const panel = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let timer = 0;
    let waiting: boolean | null = null; // what the timer is about to do
    const plan = (next: boolean | null) => {
      if (next === waiting) return;
      window.clearTimeout(timer);
      waiting = next;
      if (next === null) return;
      timer = window.setTimeout(
        () => {
          waiting = null;
          setOpen(next);
        },
        next ? OPEN_AFTER : CLOSE_AFTER,
      );
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      plan(event.clientX <= EDGE ? true : event.clientX > WIDTH + 12 ? false : null);
    };
    // Leaving the window over its left edge also means "towards the menu".
    const leave = (event: PointerEvent) => event.pointerType === "mouse" && plan(event.clientX <= EDGE ? true : false);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (panel.current?.contains(document.activeElement)) button.current?.focus();
      setOpen(false);
    };
    window.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
    <>
      <button ref={button} className="menu-button" aria-expanded={open} aria-controls="side" onClick={() => setOpen(!open)}>
        <span className="bars" aria-hidden="true" /> <span className="word">Menu</span>
      </button>
      <div className="edge" aria-hidden="true" />
      <div className={open ? "scrim open" : "scrim"} onClick={() => setOpen(false)} />
      <nav
        id="side"
        ref={panel}
        className={open ? "side open" : "side"}
        aria-label="Pages"
        inert={!open}
        onBlur={(event) => {
          // Tabbing out of the last page name closes the menu; a click on empty space inside does not.
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <div className="side-world">{seen && <Scene of="menu" live={{ pointed }} />}</div>
        {groups.map((group) => (
          <div key={group.title}>
            <h2>{group.title}</h2>
            {group.items.map((item) => (
              <button
                key={item.key}
                style={{ "--n": order.indexOf(item.key) } as CSSProperties}
                onPointerEnter={() => setPointed(order.indexOf(item.key))}
                aria-current={view === item.key ? "page" : undefined}
                onClick={() => {
                  onChoose(item.key);
                  if (!window.matchMedia("(hover: hover)").matches) setOpen(false);
                }}
              >
                {item.name}
                <small>{item.hint}</small>
              </button>
            ))}
          </div>
        ))}
      </nav>
    </>
  );
}

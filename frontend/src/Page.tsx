import type { ReactNode } from "react";

/** The dark opening of every page: a title, a sentence, a picture in 3D, and hills down to the rest of the page. */
export function Hero({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <div className="hero">
      <h2 className="title">{title}</h2>
      {intro && <div className="intro">{intro}</div>}
      {children}
      <svg className="hills" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#1d5c4d" d="M0 70C180 10 340 20 520 62s330 40 520-8 280-34 400 6v60H0Z" />
        <path fill="#3d7a66" d="M0 96c200-46 380-30 560-6s340 26 520-6 260-28 360-2v38H0Z" />
        <path fill="#f5f8f6" d="M0 112c240-24 460-18 700-4s500 4 740-10v22H0Z" />
      </svg>
    </div>
  );
}

/** One titled part of a page. The outer element stays still, so links to it land in the right place while the panel moves in. */
export function Part({ name, title, side, children }: { name?: string; title: string; side?: ReactNode; children: ReactNode }) {
  return (
    <section className="anchor" data-part={name} aria-label={title}>
      <div className="part">
        <div className="heading">
          <h2>{title}</h2>
          {side}
        </div>
        {children}
      </div>
    </section>
  );
}

/** A row of buttons of which one is on. */
export function Switch<Key extends string | number>({ label, options, value, onChange }: { label: string; options: [Key, string][]; value: Key; onChange: (key: Key) => void }) {
  return (
    <div role="group" aria-label={label} className="switch">
      {options.map(([key, words]) => (
        <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>
          {words}
        </button>
      ))}
    </div>
  );
}

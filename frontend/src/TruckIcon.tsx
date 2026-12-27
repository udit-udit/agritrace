/** A small truck seen from the side, the same one that drives on the map. */
export default function TruckIcon({ colour, loaded = true }: { colour: string; loaded?: boolean }) {
  return (
    <svg className="truck-icon" viewBox="0 0 44 28" width="44" height="28" aria-hidden="true">
      {loaded && <circle cx="13" cy="8" r="7" fill="#e3b562" stroke="#a8742a" strokeWidth="2" />}
      <path d="M1 13h26v9H1z M29 7h7l6 7v8H29z" fill={colour} />
      <path d="M32 9.500h3l3.500 4.500H32z" fill="#dcefe7" />
      <g fill="#0a211b" stroke="#fff" strokeWidth="1.500">
        <circle cx="9" cy="23" r="3.800" />
        <circle cx="34" cy="23" r="3.800" />
      </g>
    </svg>
  );
}

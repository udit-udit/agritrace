import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import { buyerName, type Day, lotName, type Place, type Plan, type Trip, truckColour } from "./api";

const BLOCK_MS = 3600; // how long one block of the day lasts when it is played
const COLLECTED = "#1d5c4d";
const WAITING = "#d99a3d";
const MISSED = "#c62828";
const at = (place: Place): L.LatLngTuple => [place.lat, place.lon];
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Names are added as text, never as HTML. */
function label(text: string) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

/** A small truck seen from the side. The bale on it shows only once it is loaded. */
function truckShape(name: string, colour: string) {
  const holder = document.createElement("span");
  holder.innerHTML = `<svg viewBox="0 0 44 28" width="44" height="28"><g class="body"><circle class="load" cx="13" cy="8" r="7" fill="#e3b562" stroke="#a8742a" stroke-width="2"/><path d="M1 13h26v9H1z M29 7h7l6 7v8H29z" stroke="#fff" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke"/><path d="M32 9.500h3l3.500 4.500H32z" fill="#dcefe7"/><g fill="#0a211b" stroke="#fff" stroke-width="1.5"><circle cx="9" cy="23" r="3.800"/><circle cx="34" cy="23" r="3.800"/></g></g></svg>`;
  holder.querySelector("path")!.setAttribute("fill", colour);
  holder.append(label(name));
  return holder;
}

/** Where a truck is after a share (0 to 1) of its trip: yard, farm, buyer, yard. Also whether it has loaded. */
function along(path: L.LatLngTuple[], share: number): { point: L.LatLngTuple; loaded: boolean } {
  const legs = path.slice(1).map((end, n) => Math.hypot(end[0] - path[n][0], (end[1] - path[n][1]) * Math.cos((end[0] * Math.PI) / 180)));
  let left = share * legs.reduce((sum, leg) => sum + leg, 0);
  for (let n = 0; n < legs.length; n++) {
    if (left <= legs[n] || n === legs.length - 1) {
      const part = legs[n] ? Math.min(1, left / legs[n]) : 1;
      const [a, b] = [path[n], path[n + 1]];
      return { point: [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part], loaded: n > 0 };
    }
    left -= legs[n];
  }
  return { point: path[0], loaded: false };
}

/** Wide enough for the name; the pin's tip marks the spot. */
const pinWidth = (name: string) => Math.min(170, 22 + name.length * 7.2);

type Props = {
  day: Day;
  plan: Plan;
  chosen: string | null; // the load picked here or in the timetable
  pointed: string | null; // the load under the pointer in the timetable
  onChoose: (lot: string | null) => void;
};

/** The day's trips. Pick a block, a truck or a load, or play the whole day. */
export default function RouteMap({ day, plan, chosen, pointed, onChoose }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const drawing = useRef<L.LayerGroup | null>(null);
  const trucks = useRef<L.LayerGroup | null>(null);
  const farms = useRef(new Map<string, L.CircleMarker>());
  const played = useRef(0); // blocks played so far, with a fraction
  const done = useRef(new Set<string>());
  const [block, setBlock] = useState<number | null>(null);
  const [truck, setTruck] = useState<string | null>(null);
  const [film, setFilm] = useState<"off" | "playing" | "paused">("off");
  const [collected, setCollected] = useState(0);
  const lots = new Map(day.lots.map((lot) => [lot.id, lot]));
  const pathOf = (trip: Trip): L.LatLngTuple[] => {
    const buyer = day.buyers.find((b) => b.id === trip.buyer)!;
    return [at(day.yard!), at(lots.get(trip.lot)!.place!), at(buyer.place!), at(day.yard!)];
  };

  const everywhere = () => {
    const places = [day.yard, ...day.lots.map((l) => l.place), ...day.buyers.map((b) => b.place)];
    return L.latLngBounds(places.filter((p) => p !== null).map(at));
  };
  const stopFilm = () => {
    setFilm("off");
    played.current = 0;
    done.current.clear();
    setCollected(0);
    trucks.current?.clearLayers();
  };
  // Another plan or day starts from a clean map.
  useEffect(() => {
    stopFilm();
    setBlock(null);
  }, [day, plan]);

  useEffect(() => {
    const created = L.map(box.current!, { scrollWheelZoom: false, zoomControl: false, zoomSnap: 0.25 });
    L.control.zoom({ position: "topright" }).addTo(created);
    created.fitBounds(everywhere(), { padding: [36, 36] });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(created);
    // The wheel scrolls the page until the map is clicked, so nobody gets stuck on it.
    created.on("click", () => {
      created.scrollWheelZoom.enable();
      onChoose(null);
    });
    created.on("mouseout", () => created.scrollWheelZoom.disable());
    map.current = created;
    drawing.current = L.layerGroup().addTo(created);
    trucks.current = L.layerGroup().addTo(created);
    const resized = new ResizeObserver(() => created.invalidateSize());
    resized.observe(box.current!);
    return () => {
      resized.disconnect();
      created.remove();
    };
  }, [day]);

  useEffect(() => {
    const layer = drawing.current!;
    layer.clearLayers();
    farms.current.clear();
    const missed = new Set(plan.uncollected_lots);
    const focus = pointed ?? chosen;
    const focusTrip = plan.trips.find((trip) => trip.lot === focus);
    // A trip outside the chosen block or truck is still shown when it is the one being looked at.
    const shown = plan.trips.filter((trip) => trip === focusTrip || ((block === null || trip.block === block) && (truck === null || trip.truck === truck)));

    for (const trip of shown) {
      const [yard, farm, buyer] = pathOf(trip);
      const faded = focusTrip && trip !== focusTrip;
      const color = truckColour(day, trip.truck);
      const lot = lots.get(trip.lot)!;
      // Empty legs are thin and dashed, the loaded leg is thick, so crossing trips can be told apart.
      for (const leg of [[yard, farm], [buyer, yard]])
        L.polyline(leg, { color, weight: 2, dashArray: "3 6", opacity: faded ? 0.08 : 0.55, interactive: false }).addTo(layer);
      L.polyline([farm, buyer], { color: "#fff", weight: trip === focusTrip ? 10 : 7, opacity: faded ? 0 : 0.8, interactive: false }).addTo(layer);
      L.polyline([farm, buyer], { color, weight: trip === focusTrip ? 7 : 4, opacity: faded ? 0.12 : 0.95, interactive: false }).addTo(layer);
      // A wide line nobody sees, so the trip is easy to hit with a finger or a mouse.
      if (faded) continue;
      L.polyline([farm, buyer], { weight: 22, opacity: 0 })
        .bindTooltip(label(`${trip.truck}, block ${trip.block}: ${lotName(lot)} to ${buyerName(day, trip.buyer)}, ${trip.km} km`), { sticky: true })
        .on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onChoose(trip.lot);
        })
        .addTo(layer);
    }

    const named = new Set<string>();
    for (const lot of day.lots) {
      const left = missed.has(lot.id);
      const active = left || film !== "off" || shown.some((trip) => trip.lot === lot.id);
      const faded = (focus !== null && lot.id !== focus) || !active;
      const fill = left ? MISSED : film !== "off" && !done.current.has(lot.id) ? WAITING : COLLECTED;
      const dot = L.circleMarker(at(lot.place!), {
        radius: 5 + Math.sqrt(lot.tonnes) * 1.8 + (lot.id === focus ? 3 : 0),
        color: "#fff",
        weight: 2,
        opacity: faded ? 0.5 : 1,
        fillColor: fill,
        fillOpacity: faded ? 0.35 : 1,
      })
        .bindTooltip(label(`${lotName(lot)}, ${lot.tonnes} t${left ? ", not collected" : ""}`))
        .on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onChoose(lot.id);
        })
        .addTo(layer);
      farms.current.set(lot.id, dot);
      if (!named.has(lot.village)) {
        named.add(lot.village);
        L.marker(at(lot.place!), { interactive: false, icon: L.divIcon({ className: "place", html: label(lot.village), iconSize: [120, 18], iconAnchor: [60, -10] }) }).addTo(layer);
      }
    }
    for (const buyer of day.buyers) {
      const name = buyerName(day, buyer.id);
      L.marker(at(buyer.place!), { icon: L.divIcon({ className: "pin buyer-pin", html: label(name), iconSize: [pinWidth(name), 26], iconAnchor: [pinWidth(name) / 2, 33] }), zIndexOffset: 500 })
        .bindTooltip(label(`${name}: receives ${plan.buyers.find((b) => b.id === buyer.id)?.delivered_t.toFixed(1)} t, takes up to ${buyer.capacity_t} t`))
        .addTo(layer);
    }
    L.marker(at(day.yard!), { icon: L.divIcon({ className: "pin yard-pin", html: label("Yard"), iconSize: [50, 26], iconAnchor: [60, 13] }), interactive: false, zIndexOffset: 400 }).addTo(layer);
  }, [day, plan, block, truck, chosen, pointed, film]);

  // Play the day: every truck drives its trip in the block, and a farm turns green when its straw is loaded.
  useEffect(() => {
    if (film !== "playing") return;
    const layer = trucks.current!;
    layer.clearLayers();
    const pins = new Map<string, L.Marker>();
    let last = performance.now();
    let request = 0;
    const tick = (now: number) => {
      played.current += Math.min(now - last, 100) / BLOCK_MS;
      last = now;
      const index = Math.floor(played.current);
      if (index >= day.blocks.length) {
        stopFilm();
        setBlock(null);
        return;
      }
      const current = day.blocks[index];
      setBlock(current);
      const before = done.current.size;
      for (const trip of plan.trips) {
        if (truck !== null && trip.truck !== truck) continue;
        const place = day.blocks.indexOf(trip.block);
        const here = along(pathOf(trip), still() ? 1 : Math.min(1, (played.current - index) * 1.08));
        if (place < index || (place === index && here.loaded)) {
          if (!done.current.has(trip.lot)) {
            done.current.add(trip.lot);
            farms.current.get(trip.lot)?.setStyle({ fillColor: COLLECTED });
          }
        }
        if (place !== index) continue;
        let pin = pins.get(trip.truck);
        if (!pin) {
          const icon = L.divIcon({ className: "truck-pin", html: truckShape(trip.truck, truckColour(day, trip.truck)), iconSize: [44, 28], iconAnchor: [22, 20] });
          pin = L.marker(here.point, { icon, interactive: false, zIndexOffset: 1000 }).addTo(layer);
          pins.set(trip.truck, pin);
        }
        pin.getElement()?.classList.toggle("west", here.point[1] < pin.getLatLng().lng); // it faces the way it drives
        pin.setLatLng(here.point);
        pin.getElement()?.classList.toggle("loaded", here.loaded);
      }
      if (done.current.size !== before)
        setCollected(plan.trips.filter((trip) => done.current.has(trip.lot)).reduce((sum, trip) => sum + trip.tonnes, 0));
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [film, day, plan, truck]);

  const trip = plan.trips.find((t) => t.lot === chosen);
  const lot = chosen === null ? undefined : lots.get(chosen);
  const window_ = (first: number, last: number) => (first === last ? `block ${first} only` : `blocks ${first} to ${last}`);
  const showTrip = () => trip && map.current!.flyToBounds(L.latLngBounds(pathOf(trip)), { padding: [60, 60], duration: 0.7, animate: !still() });

  return (
    <div className="explorer" ref={frame}>
      <div className="map-tools">
        <button
          className="play"
          onClick={() => {
            if (film === "playing") return setFilm("paused");
            onChoose(null);
            setFilm("playing");
          }}
        >
          <span aria-hidden="true">{film === "playing" ? "❚❚" : "▶"}</span> {film === "playing" ? "Pause" : film === "paused" ? "Carry on" : "Play the day"}
        </button>
        <div role="group" aria-label="Time shown" className="blocks">
          {[null, ...day.blocks].map((b) => (
            <button
              key={b ?? "all"}
              aria-pressed={block === b}
              onClick={() => {
                stopFilm();
                setBlock(b);
              }}
            >
              {b === null ? "All day" : `Block ${b}`}
            </button>
          ))}
        </div>
        <button onClick={() => map.current!.flyToBounds(everywhere(), { padding: [36, 36], duration: 0.7, animate: !still() })}>Show everything</button>
        {document.fullscreenEnabled && (
          <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : frame.current!.requestFullscreen())}>Full screen</button>
        )}
      </div>
      <div className="map-body">
        <div className="map-box">
          <div ref={box} className="map" role="region" aria-label="Map of truck trips" />
          {film !== "off" && (
            <p className="clock">
              Block {block}, hours {day.blocks.indexOf(block ?? day.blocks[0]) * 3} to {day.blocks.indexOf(block ?? day.blocks[0]) * 3 + 3}
              <b>{collected.toFixed(1)} t loaded</b>
            </p>
          )}
        </div>
        <aside>
          <h3>Trucks</h3>
          <ul className="truck-list">
            {day.trucks.map((t) => {
              const trips = plan.trips.filter((x) => x.truck === t.id);
              return (
                <li key={t.id}>
                  <button aria-pressed={truck === t.id} onClick={() => setTruck(truck === t.id ? null : t.id)}>
                    <i className="swatch" style={{ background: truckColour(day, t.id) }} />
                    <b>{t.id}</b>
                    <small>
                      {trips.length} {trips.length === 1 ? "trip" : "trips"}, {trips.reduce((sum, x) => sum + x.tonnes, 0).toFixed(1)} t,{" "}
                      {trips.reduce((sum, x) => sum + x.km, 0).toFixed(0)} km
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="note">{truck ? `Only ${truck} is shown. Press it again for all trucks.` : "Press a truck to see only its trips."}</p>
          <div aria-live="polite" className="chosen">
            {lot && trip ? (
              <div key={lot.id}>
                <h3>{lotName(lot)}</h3>
                <ol>
                  <li>
                    {trip.truck} leaves the yard in block {trip.block}
                  </li>
                  <li>
                    Loads <b>{trip.tonnes} t</b> at {lot.village}
                  </li>
                  <li>Delivers to {buyerName(day, trip.buyer)}</li>
                  <li>Back at the yard after {trip.km} km</li>
                </ol>
                <p className="note">The farmer can be served in {window_(lot.first_block, lot.last_block)}.</p>
                <button onClick={showTrip}>Zoom to this trip</button>
              </div>
            ) : lot ? (
              <div key={lot.id}>
                <h3>{lotName(lot)}</h3>
                <p>
                  <b>{lot.tonnes} t is not collected</b> in this plan. It could be served in {window_(lot.first_block, lot.last_block)}.
                </p>
              </div>
            ) : (
              <>
                <h3>Trip details</h3>
                <p>Press a line or a farm on the map, or a trip in the timetable below.</p>
              </>
            )}
          </div>
        </aside>
      </div>
      <ul className="legend">
        <li>
          <i className="line" /> Driving with straw
        </li>
        <li>
          <i className="line empty" /> Driving empty
        </li>
        <li>
          <i className="dot" style={{ background: COLLECTED }} /> Collected
        </li>
        {film !== "off" && (
          <li>
            <i className="dot" style={{ background: WAITING }} /> Waiting
          </li>
        )}
        <li>
          <i className="dot" style={{ background: MISSED }} /> Left in the field
        </li>
      </ul>
      <p className="note">
        A bigger dot is a heavier load. Click the map once to zoom with the wheel. Lines are straight between stops; distances use the
        straight line times 1.3 as a road estimate.
      </p>
    </div>
  );
}

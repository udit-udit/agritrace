import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { type Day, lotName, type Place, type Plan } from "./api";

const TRUCK_COLOURS = ["#1f6fb2", "#b3541e", "#7a3e9d", "#2b7a4b", "#6b6b00"];
const at = (place: Place): L.LatLngTuple => [place.lat, place.lon];

/** Names are added as text, never as HTML. */
function label(text: string) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

export default function RouteMap({ day, plan, block }: { day: Day; plan: Plan; block: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const drawing = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const places = [day.yard, ...day.lots.map((l) => l.place), ...day.buyers.map((b) => b.place)];
    const created = L.map(box.current!, { scrollWheelZoom: false });
    created.fitBounds(L.latLngBounds(places.filter((p) => p !== null).map(at)), { padding: [30, 30] });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(created);
    map.current = created;
    drawing.current = L.layerGroup().addTo(created);
    return () => {
      created.remove();
    };
  }, [day]);

  useEffect(() => {
    const layer = drawing.current!;
    layer.clearLayers();
    const yard = day.yard!;
    const missed = new Set(plan.uncollected_lots);

    for (const trip of plan.trips) {
      if (block !== null && trip.block !== block) continue;
      const lot = day.lots.find((l) => l.id === trip.lot)!;
      const buyer = day.buyers.find((b) => b.id === trip.buyer)!;
      const truck = day.trucks.findIndex((t) => t.id === trip.truck);
      L.polyline([at(yard), at(lot.place!), at(buyer.place!), at(yard)], {
        color: TRUCK_COLOURS[truck % TRUCK_COLOURS.length],
        weight: 4,
        opacity: 0.75,
      })
        .bindTooltip(label(`${trip.truck}, block ${trip.block}: ${lotName(lot)} to ${buyer.name}, ${trip.km} km`), { sticky: true })
        .addTo(layer);
    }
    for (const lot of day.lots) {
      const left = missed.has(lot.id);
      L.circleMarker(at(lot.place!), {
        radius: left ? 10 : 7,
        color: "#fff",
        weight: 2,
        fillColor: left ? "#c62828" : "#1d5c4d",
        fillOpacity: 1,
      })
        .bindTooltip(label(`${lotName(lot)}, ${lot.tonnes} t${left ? ", not collected" : ""}`))
        .addTo(layer);
    }
    for (const buyer of day.buyers) {
      L.marker(at(buyer.place!), { icon: L.divIcon({ className: "pin buyer-pin", html: label(buyer.id), iconSize: [58, 24] }) })
        .bindTooltip(label(buyer.name))
        .addTo(layer);
    }
    L.marker(at(yard), { icon: L.divIcon({ className: "pin yard-pin", html: label("Yard"), iconSize: [46, 24], iconAnchor: [23, 34] }) }).addTo(layer);
  }, [day, plan, block]);

  return (
    <>
      <div ref={box} className="map" role="region" aria-label="Map of truck trips" />
      <ul className="legend">
        {day.trucks.map((truck, n) => (
          <li key={truck.id}>
            <i style={{ background: TRUCK_COLOURS[n % TRUCK_COLOURS.length] }} /> {truck.id}
          </li>
        ))}
        <li>
          <i className="dot" style={{ background: "#1d5c4d" }} /> Collected
        </li>
        <li>
          <i className="dot" style={{ background: "#c62828" }} /> Left in the field
        </li>
      </ul>
      <p className="note">Lines are drawn straight between stops. Distances use the straight line times 1.3 as a road estimate.</p>
    </>
  );
}

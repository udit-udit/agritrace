import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

export type Stop = { key: string; label: string; lat: string; lon: string; kind: "yard" | "farm" | "buyer" };

const COLOURS = { yard: "#1f2b26", farm: "#1d5c4d", buyer: "#7a4a12" };
const placed = (stop: Stop) => stop.lat !== "" && stop.lon !== "" && Math.abs(Number(stop.lat)) <= 90 && Math.abs(Number(stop.lon)) <= 180;

type Props = { stops: Stop[]; chosen: string; onPlace: (lat: string, lon: string) => void; onChoose: (key: string) => void };

/** Click the map to put the chosen farm, buyer or yard there. */
export default function PlacePicker({ stops, chosen, onPlace, onChoose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const place = useRef(onPlace);
  place.current = onPlace;
  const first = useRef(stops);

  useEffect(() => {
    const map = L.map(box.current!, { scrollWheelZoom: false });
    view.current = map;
    const points = first.current.filter(placed).map((s): L.LatLngTuple => [Number(s.lat), Number(s.lon)]);
    map.fitBounds(L.latLngBounds(points.length ? points : [[30.05, 75.65], [30.4, 76.05]]), { padding: [30, 30], maxZoom: 13 });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on("click", (event) => {
      const spot = event.latlng.wrap();
      place.current(spot.lat.toFixed(4), spot.lng.toFixed(4));
    });
    layer.current = L.layerGroup().addTo(map);
    return () => {
      map.remove();
    };
  }, []);

  useEffect(() => {
    layer.current!.clearLayers();
    for (const stop of stops.filter(placed)) {
      const name = document.createElement("span"); // names are added as text, never as HTML
      name.textContent = stop.label;
      L.circleMarker([Number(stop.lat), Number(stop.lon)], {
        radius: stop.key === chosen ? 11 : 7,
        color: stop.key === chosen ? "#b9772a" : "#fff",
        weight: stop.key === chosen ? 4 : 2,
        fillColor: COLOURS[stop.kind],
        fillOpacity: 1,
        bubblingMouseEvents: false,
      })
        .bindTooltip(name)
        .on("click", () => onChoose(stop.key))
        .addTo(layer.current!);
    }
  }, [stops, chosen, onChoose]);

  // A place typed as coordinates can be off the screen, so bring it into view.
  const spot = stops.find((stop) => stop.key === chosen);
  const [lat, lon] = spot && placed(spot) ? [Number(spot.lat), Number(spot.lon)] : [null, null];
  useEffect(() => {
    if (lat !== null && lon !== null && !view.current!.getBounds().contains([lat, lon])) view.current!.setView([lat, lon], undefined, { animate: false });
  }, [lat, lon]);

  return <div ref={box} className="map" role="region" aria-label="Map for choosing locations" />;
}

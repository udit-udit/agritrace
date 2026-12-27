import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { type CropField, type Crops, shortDate, type Stage, STAGES } from "./api";

type Props = {
  crops: Crops;
  image: number;
  only: Stage | null;
  colours: boolean;
  chosen: string;
  focus?: number; // a new number brings the chosen field into the middle
  onChoose: (id: string) => void;
};

export default function CropMap({ crops, image, only, colours, chosen, focus = 0, onChoose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<L.Map | null>(null);
  const photo = useRef<L.ImageOverlay | null>(null);
  const shapes = useRef<{ field: CropField; shape: L.Polygon }[]>([]);
  const choose = useRef(onChoose);
  choose.current = onChoose;

  // Draw 2,126 fields once on a canvas. Changing the date only recolours them.
  useEffect(() => {
    const map = L.map(box.current!, { scrollWheelZoom: false, preferCanvas: true, zoomSnap: 0.25, minZoom: 12, maxZoom: 17 });
    view.current = map;
    map.fitBounds(crops.corners);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, contains modified Copernicus Sentinel data 2026',
    }).addTo(map);
    photo.current = L.imageOverlay(crops.images[0].photo, crops.corners).addTo(map);
    shapes.current = crops.fields.map((field) => {
      const shape = L.polygon(field.outline).addTo(map);
      shape.on("click", () => choose.current(field.id));
      return { field, shape };
    });
    for (const { photo: url } of crops.images) new Image().src = url; // so the slider does not flicker
    return () => {
      map.remove();
    };
  }, [crops]);

  useEffect(() => {
    photo.current!.setUrl(crops.images[image].photo);
    for (const { field, shape } of shapes.current) {
      const stage = field.stages[image];
      const shown = colours && (only === null || only === stage);
      const picked = field.id === chosen;
      shape.setStyle({
        color: picked ? "#fff" : STAGES[stage].colour,
        weight: picked ? 4 : 1,
        opacity: picked || shown ? 1 : 0,
        fillColor: STAGES[stage].colour,
        fillOpacity: shown ? 0.55 : 0,
      });
      shape.unbindTooltip().bindTooltip(`${field.id}: ${STAGES[stage].name.toLowerCase()}, ${field.hectares} ha`, { sticky: true });
      if (picked) shape.bringToFront();
    }
  }, [crops, image, only, colours, chosen]);

  useEffect(() => {
    const found = shapes.current.find(({ field }) => field.id === chosen);
    if (focus && found) view.current!.fitBounds(found.shape.getBounds(), { maxZoom: 15.5, animate: false });
    // only when asked, not each time another field is pressed. No zoom film: the next step can remove the map before it ends
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return (
    <div
      ref={box}
      className="map crop-map"
      role="region"
      aria-label={`Map of fields near Sangrur on ${shortDate(crops.images[image].date)}`}
    />
  );
}

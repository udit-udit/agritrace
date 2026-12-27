import { useEffect, useState } from "react";
import Alerts from "./Alerts";
import { type Crops, shortDate, type Stage, STAGE_KEYS, STAGES, useApi } from "./api";
import CropMap from "./CropMap";
import FieldHistory from "./FieldHistory";
import HarvestCheck from "./HarvestCheck";
import { Hero, Part } from "./Page";
import PickupForm, { loadsFor, type PickupAsk } from "./PickupForm";
import PickupPlan from "./PickupPlan";
import { keepList, savedList } from "./savedList";
import { Scene } from "./Scene";
import SupplyView from "./SupplyView";

const SECONDS_PER_IMAGE = 1.5;
const whole = (hectares: number) => Math.round(hectares).toLocaleString("en-IN");

/** Start on the date when the most crop is about to be cut: that is when pickups get planned. */
const busiest = (crops: Crops) => {
  const maturing = crops.images.map((image) => image.hectares.maturing);
  return maturing.indexOf(Math.max(...maturing));
};

/** Start with the largest field that went through every stage, so its history explains them all. */
const example = (crops: Crops) => {
  const full = crops.fields.filter((f) => STAGE_KEYS.every((stage) => f.stages.includes(stage)));
  return (full.length ? full : crops.fields).reduce((a, b) => (b.hectares > a.hectares ? b : a)).id;
};

export default function CropView() {
  const { data, error } = useApi<Crops>("/api/crops");
  if (error) return <p role="alert">Could not load the crop map. {error}.</p>;
  if (!data) return <p role="status">Loading the crop map…</p>;
  return <CropSeason crops={data} />;
}

function CropSeason({ crops }: { crops: Crops }) {
  // The list belongs to one image date, because each request is checked against that image.
  const [list, setList] = useState(() => savedList(crops));
  // Come back to the date of a saved list, so its fields and plan match the map.
  const [image, setImage] = useState(() => {
    const at = crops.images.findIndex((shot) => shot.date === list.date);
    return list.requests.length && at >= 0 ? at : busiest(crops);
  });
  const [chosen, setChosen] = useState(() => example(crops));
  const [only, setOnly] = useState<Stage | null>(null);
  const [colours, setColours] = useState(true);
  const [playing, setPlaying] = useState(false);
  const lastImage = crops.images.length - 1;
  const { date, hazy, hectares } = crops.images[image];

  useEffect(() => {
    if (!playing) return;
    if (image === lastImage) return setPlaying(false);
    const timer = setTimeout(() => setImage(image + 1), SECONDS_PER_IMAGE * 1000);
    return () => clearTimeout(timer);
  }, [playing, image, lastImage]);

  useEffect(() => keepList(list), [list]);

  const field = crops.fields.find((f) => f.id === chosen)!;
  const listed = list.date === date ? list.requests : [];
  const room = crops.pickup_limits.max_loads - listed.reduce((sum, ask) => sum + loadsFor(ask.hectares, crops.pickup_limits), 0);
  const addRequest = (ask: PickupAsk) =>
    setList((old) => ({ date, requests: old.date === date ? [...old.requests, ask] : [ask] }));
  const recordInspection = (id: string, record: Partial<PickupAsk>) =>
    setList((old) => ({ ...old, requests: old.requests.map((r) => (r.field === id ? { ...r, ...record } : r)) }));
  const removeRequest = (id: string) => setList((old) => ({ ...old, requests: old.requests.filter((r) => r.field !== id) }));

  const pick = (n: number) => {
    setPlaying(false);
    setImage(n);
  };
  const play = () => {
    if (!playing && image === lastImage) setImage(0);
    setPlaying(!playing);
  };

  return (
    <div className="crop-page">
      <Hero
        title="The harvest, seen from space"
        intro={
          <p>
            {crops.fields.length.toLocaleString("en-IN")} real fields in a 5 km square near Sangrur, watched by satellite from September to
            December.
          </p>
        }
      >
        <p className="result">
          {hazy
            ? `${shortDate(date)}: too hazy to judge any field.`
            : `${shortDate(date)}: ${whole(hectares.maturing)} ha close to harvest, ${whole(hectares.harvested)} ha already cut.`}
        </p>
        <Scene of="slab" live={{ photo: crops.images[image].photo }} />
        <p className="key">The real image of {shortDate(date)}. It changes as you move through the season below.</p>
      </Hero>

      <Part title="Watch the season pass">
      <div className="season">
        <button onClick={play}>{playing ? "Pause" : "Play season"}</button>
        <div>
          <div className="columns" aria-hidden="true">
            {crops.images.map((shot, n) => (
              <div key={shot.date} className={n === image ? "column now" : "column"} onClick={() => pick(n)}>
                <div>
                  {[...STAGE_KEYS].reverse().map(
                    (stage) =>
                      shot.hectares[stage] > 0 && (
                        <i key={stage} title={`${shortDate(shot.date)}: ${STAGES[stage].name}, ${whole(shot.hectares[stage])} ha`}
                          style={{ flexGrow: shot.hectares[stage], background: STAGES[stage].colour }} />
                      ),
                  )}
                </div>
                <span>{shortDate(shot.date)}</span>
              </div>
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={lastImage}
            value={image}
            onChange={(event) => pick(Number(event.target.value))}
            aria-label="Image date"
            aria-valuetext={shortDate(date)}
          />
        </div>
      </div>

      <div className="stages" role="group" aria-label="Show one stage only">
        {STAGE_KEYS.map((stage) => (
          <button key={stage} aria-pressed={only === stage} onClick={() => setOnly(only === stage ? null : stage)}>
            <i className="dot" style={{ background: STAGES[stage].colour }} /> {STAGES[stage].name} <b>{whole(hectares[stage])} ha</b>
          </button>
        ))}
        <label className="check">
          <input type="checkbox" checked={colours} onChange={(event) => setColours(event.target.checked)} /> Colour the fields
        </label>
      </div>

      {hectares.maturing > 0 && (
        <p className="visits">
          <a className="download" href={`/api/crops/visits/${date}.csv`} download>
            Download farmer visit list (CSV)
          </a>{" "}
          <small>
            {crops.fields.filter((f) => f.stages[image] === "maturing").length.toLocaleString("en-IN")} maturing fields, largest first.
            A satellite sign only: ask the farmer.
          </small>
        </p>
      )}

      </Part>

      <Part title="Choose a field">
      <p>Press a field to see its season, then ask for a pickup beside the map.</p>
      <div className="crops">
        <CropMap crops={crops} image={image} only={only} colours={colours} chosen={chosen} onChoose={setChosen} />
        <aside aria-live="polite">
          <FieldHistory id={chosen} image={image} onImage={pick} />
          <PickupForm
            key={`${chosen} ${date}`}
            field={field}
            stage={field.stages[image]}
            date={date}
            asked={listed.some((r) => r.field === chosen)}
            room={room}
            limits={crops.pickup_limits}
            onAsk={addRequest}
          />
          {list.requests.length > 0 && list.date !== date && (
            <p className="note">
              Your list is for {shortDate(list.date)}. Adding a field now starts a new list for {shortDate(date)}.
            </p>
          )}
        </aside>
      </div>
      </Part>

      {list.requests.length > 0 && <Part title="Your pickup plan"><PickupPlan date={list.date} requests={list.requests} onRemove={removeRequest} onRecord={recordInspection} onClear={() => setList({ date: "", requests: [] })} /></Part>}

      <Part title="Can the buyers take all this straw?">
        <SupplyView rows={crops.supply} perDay={crops.buyer_t_per_day} />
      </Part>

      <Part title="Will the buyers have enough next week?">
        <Alerts date={date} />
      </Part>

      <Part title="Can we trust the word &quot;maturing&quot;?">
        <HarvestCheck rows={crops.harvest_check} />
      </Part>

      <Part title="How to read this map">
      <p>
        Field borders are worked out from the images and are not surveyed. Stages come from simple rules on how green and how moist a
        field looks, and have not been checked on the ground. Each date uses only images taken up to that day. A satellite cannot tell
        that straw is ready to collect, so a farmer must confirm before a truck is booked.
      </p>
      <p className="note">Images: {crops.source}. Contains modified Copernicus Sentinel data 2026.</p>
      </Part>
    </div>
  );
}

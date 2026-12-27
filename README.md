# AgriTrace

Shared scheduling and matching for crop residue collection.

**Problem statement:** HLT-WM-10, Crop residue collection scheduling  
**Event:** HyperLearningTech Winter Hackathon '26 (solo entry)  
**Live site:** https://agritrace-svs7.onrender.com (the free server sleeps when unused, so the
first visit can take about a minute)

## Problem

Farmers have a short window to clear crop residue after harvest. If buyers or
transport are unavailable at the right time, avoiding residue burning becomes
harder.

## Proposed solution

AgriTrace matches each straw lot to a buyer and a truck before the farmer's
deadline. It compares a manual nearest-first schedule with an optimised one and
reports uncollected tonnes and travel distance for both.

It also reads real satellite images to show which fields are close to harvest, and turns a
farmer's confirmed field into truck trips.

## What works

- four simulated planning days with farms, trucks, buyer capacity and pickup windows
- a nearest-first schedule, used as the manual baseline
- a deadline-first schedule, a smarter simple rule and a tougher comparison
- an optimised schedule that picks truck, time block and buyer together (OR-Tools CP-SAT):
  fewest uncollected tonnes first, then buyers' minimum orders, then shortest distance,
  then earliest finish
- a repair engine for truck breakdowns: finished trips stay, the rest is replanned, and
  promised pickups are kept where that costs no straw or buyer orders
- your own day: type in or upload (CSV) farms, trucks and buyers, place them by
  clicking the map or typing coordinates, and get the same three schedules, checked. Nothing is stored on the server
- village fairness: the share of each village's straw that each plan collects, and a fair
  plan that raises the worst share without leaving more straw. On the invented "Two trucks
  only" day the worst village goes from 0% to 54% for 18 km more. That day was chosen to
  show the effect: it appeared on 3 of 60 randomly varied days
- dispatcher controls: put a farm first, or lock it to a truck and time with a reason. An
  impossible lock is refused with why, and the page shows what the choice costs in straw and
  distance
- extra support: the day scheduled again with one more truck, one more baler or both, with
  invented hire prices. This page assumes no straw is baled yet. On the "Two trucks only" day
  a truck adds 4.1 t and a baler 4.0 t, but both together add 12.3 t. The page leads with the
  money made after paying the hire: on the Sangrur day INR 18,710 for both, and a loss of
  INR 4,000 for a truck alone, because baling is what holds that day up
- if things go wrong: each plan faces the same 1,000 days of truck breakdowns (10% a truck),
  farms not ready (10%) and rain (5% a block), all assumed, with nobody replanning. On the
  Sangrur day the optimised plan leaves 9.8 t on average against 10.2 t for deadline first;
  on the five-farm day deadline first does better (3.8 t against 4.4 t)
- 100 farms: on five invented days with 100 farms and 20 trucks the optimised plan leaves
  68 t on average, deadline first 80 t and manual 102 t. These are saved results, up to 35
  seconds of planning a day (`python -m app.large_day`)
- rain week: the real seven-day forecast for Sangrur, and for each day the straw, bales (300 kg
  each) and truck trips its rain could hit, if that day had the chosen day's work. An invented
  rainy week, labelled as such, shows the page when the real one is dry
- storage orders: a farmer can order room in a covered store or cover sheets for the wet days,
  at invented prices. An order that does not fit is refused with the first full day named
- rain advice for the dispatcher: which loads would be left in the open
  (heaviest first), and the day planned again with a covered store and one hired truck. Straw
  a plant can take is still sold; the store gets only the rest. On the "Two trucks only" day
  this takes the straw left outside from 9.9 t to none, all from the extra truck. The page sets
  this beside doing nothing, with the sale value of the straw at risk and the hire cost
- hire a baler: six invented balers in real towns near Sangrur, with the price for your field
  (baling hours and the drive), distance, what is included, who has each one this week and
  when it is free. Press a free time to book it, for practice only
- a calendar for the baler owner: keep a block for your own fields, and farmers' baling and
  pickups move to match. It shows blocks hired out and the income, at an invented INR 1,500
  a block
- moisture limits: each load has a moisture level and each plant a highest level it accepts,
  so the optimiser must also match straw to a plant that will take it. The "Four plants,
  moisture limits" day has a pellet plant (12%), board mill (15%), power plant (20%) and
  biogas plant (35%). These limits are invented for the demo
- buyer results: how much arrives in each block, played as silos filling up, which farms
  supply each plant, share of capacity used, and a warning when a minimum order will not be met
- a web page (React) with the schedule comparison, buyer results and the 500-day test. The
  tabs slide in from the left edge, and the top bar names the page, the example day and
  whether its numbers are simulated or real. The bar's font is
  [Bricolage Grotesque](https://fontsource.org/fonts/bricolage-grotesque) (OFL)
- 3D pictures ([Three.js](https://threejs.org)) drawn from the same figures, which the page
  also gives in words. If frames come late, the pictures lose detail first and then hold still
- on wide screens, a quartz staircase beside the page, where a straw bale topples down one step
  at a time as you scroll. It is decoration only, and phones and small windows leave it out
- on the schedule page, which opens on the four-plant day: the time of each block (assumed to
  start at 6 am), the day played on the map, the three plans as a race, and what the
  extra straw is worth at our assumed yield and an invented INR 2,400 a tonne
- a truck breakdown page: it starts with every truck running and today's plan. Press a truck
  that has failed and choose the time to see the repaired schedule, the
  straw saved and which farmers to call. Try hiring a spare truck, or keep every farm
  whose truck still works
- a map of every truck trip (Leaflet, OpenStreetMap)
- a crop map page: 2,126 real fields coloured by stage over the satellite photo, with a date
  slider, hectares in each stage and the season of any field you click
- a web API (FastAPI) that returns all three schedules for a day as JSON, and the crop
  stages, field histories and satellite photos
- pickup requests in four steps for farmers, answered with a truck and a time, and a trip
  sheet for drivers
- each tab has its own link, and the pickup list is kept in the browser across a refresh
- a list of farmers to visit, a view of straw against buyer capacity, and a check of how
  often "maturing" fields were soon cut
- the whole site in English, Hindi or Punjabi, switched in the top bar and remembered for the
  next visit. The translations are in one file,
  [words.txt](frontend/src/words.txt), one line per sentence. A sentence without a
  translation stays in English, and so do the CSV files
- an independent checker that rejects any schedule breaking a window, truck or buyer limit
- ten real satellite images of farmland near Sangrur, September to December 2026, and
  2,126 field outlines found in them with a watershed
- crop stage rules that label each field growing, maturing, harvested, next crop or
  unknown on each date

## From field to truck

1. On the **Crop map** tab, choose an image date. For fields marked maturing,
   **Download farmer visit list** gives a CSV of them, largest first, with location and straw estimate.
2. On the **Request a pickup** tab, the farmer presses the field on the map or types its
   coordinates, then says whether the straw is baled, cut or still standing. A field that is
   not cut cannot ask.
3. The farmer corrects the size in acres or hectares and picks the times of day a truck may
   come (four blocks of 3 h, assumed to start at 6 am). A field with more than 6 t of loaded
   straw is split into several truck loads. One plan holds at most 20 loads.
   If the straw still needs raking and baling, loads wait for one of two invented balers
   (rake 2 ha/h, 1 h to travel, bale 4 t/h, 2 h to check and load; a block is 3 h). A load
   the baler cannot finish inside the window is listed as left, with that reason.
4. Choose how to sell it. Three mock offers show what is left per field after preparation,
   transport and handling:

   | Offer | Price per t | Net per t | Field clear | Money |
   |---|---|---|---|---|
   | Direct to a plant | 2,400 | 1,100 | day 4 | day 6 |
   | Through the straw bank | 2,700 | 1,000 | day 1 | day 12 |
   | Local pickup | 1,800 | 1,150 | day 2 | day 3 |

   An offer that clears the field too late cannot be picked. The others are sorted by the
   what matters most to the farmer: money, clearing sooner or being paid sooner. The farmer's
   choice is what gets planned: straw goes only to that kind of buyer, and local pickup
   uses none of our trucks. The invented straw bank holds 60 t, starts the day with 48 t
   and sends 6 t out after each of blocks 1 to 3. A truck tips there only if the straw fits
   at that moment, and the page shows the stock block by block. Later days are not modelled.
5. The optimiser gives each load a truck, block and buyer, and the independent checker
   verifies the plan. The farmer sees which truck comes and when, and a load left out is
   listed with a reason. The **Crop map** tab shows the dispatcher the same requests.
6. An order of 10 t or INR 25,000 or more, or one whose area is over 20% off the outline, is
   **held** until an inspection result is recorded. A pass releases it up to a chosen block
   and a fail removes it. The price used for this limit (INR 2,400 a tonne) is a demo value.
7. **Download trip sheet** gives drivers a CSV of block, truck, load, estimated tonnes,
   location, buyer and trip distance. Held loads are left off.

It is a practice flow: nothing is saved, booked or paid.

## Straw estimate

The satellite measures area only. Tonnes come from two figures we assumed for the demo and
have not measured:

| Figure | Low | Likely | High |
|---|---|---|---|
| Dry paddy straw per hectare | 5 t | 6.25 t | 7.5 t |
| Share a baler picks up | 50% | 60% | 70% |
| Dry straw for a buyer, per hectare | 2.5 t | 3.75 t | 5.25 t |

For example, a 2 hectare field is shown as 5 to 10.5 dry tonnes, most likely 7.5 t. A truck
also carries the water in the straw. At an assumed 15% moisture, 7.5 dry tonnes weigh 8.8 t
loaded. Truck plans use the likely loaded weight.

## Does "maturing" mean a harvest is coming?

For each image date, we counted how many fields were cut in the following images. A
calendar date cannot tell fields apart, so the comparison is every field still standing.

| Image date | Looked ahead | Maturing fields cut | All standing fields cut |
|---|---|---|---|
| 18 Sep | 15 days | 76% (25 of 33) | 2% |
| 3 Oct | 10 days | 28% (48 of 171) | 3% |
| 13 Oct | 15 days | 83% (656 of 791) | 43% |
| 28 Oct | 10 days | 91% (936 of 1,023) | 91% |
| 7 Nov | 15 days | 100% (89 of 89) | 100% |

The label helps before the harvest peak. At the peak it adds nothing, because nearly every
field is cut anyway. This is not an accuracy figure: "cut" is judged by the same satellite
rules. Repeat it with `python -m app.harvest_check` from `backend`.

## Weekly buyer alerts

For the three weeks after an image date, the page sets the straw expected from fields then
marked maturing against the buyers' minimum orders (245 t a week), for a chosen share of
farmers. We have no harvest-date forecast, so the chance that a maturing field is cut in
week 1, 2 or 3 is **assumed**: 25%, 45% and 20%. A rainy case moves every field a week
later at once, since nearby fields share their weather.

## Can a neural network find the fields better?

We trained a small U-Net from scratch (1.9 million weights, 40 rounds) to find field
boundaries, on the India part of [Fields of The World](https://source.coop/kerner-lab/fields-of-the-world)
(Kerner Lab, CC-BY-4.0): Sentinel-2 chips from 2016. We compared it with our watershed on
399 test chips that played no part in training or tuning, using one image per chip:

| Method | Mean overlap (IoU) | Fields found (IoU 0.5 or more) | Middle area error |
|---|---|---|---|
| U-Net, then watershed | 0.532 | 51% | 38% |
| Greenness watershed | 0.413 | 33% | 52% |
| Square grid, ignores the image | 0.342 | 14% | 57% |

Only the 1,518 labelled fields are scored; most pixels in these chips are unlabelled.

We then ran it on our own Punjab images with the hidden-date test described under Data
(lower is better). It did not hold up: **the live map still uses the watershed.**

| Outlines | Greenness spread left inside | Same number of square pieces | Ratio |
|---|---|---|---|
| Watershed over all dates (in use) | 0.318 | 0.485 | 0.66 |
| U-Net | 0.351 | 0.467 | 0.75 |

The test is measured in greenness, which the watershed is built from, so it favours the
watershed somewhat. Without surveyed borders near Sangrur we cannot settle it further.

```
pip install -r ml/requirements.txt
python -m ml.fetch_data   # about 1.1 GB
python -m ml.train        # about an hour on an Apple M4
python -m ml.compare
python -m ml.punjab
```

## Straw against buyer capacity

The crop map page sets the straw estimated to be freed between images against what the two
invented buyers (48 t a day together) could take in the same days. In the harvest rush, about
7,200 loaded tonnes more is freed than they could take, in this one 5 km square. That straw would need
storage, more buyers or a longer collection window.

## Results on simulated data

| Day | Schedule | Uncollected | Travel |
|---|---|---|---|
| Five farms | Manual (nearest first) | 6.0 t | 46.0 km |
| Five farms | Deadline first | 0.0 t | 60.0 km |
| Five farms | Optimised | 0.0 t | 60.0 km |
| Sangrur | Manual (nearest first) | 11.0 t | 426.2 km |
| Sangrur | Deadline first | 2.8 t | 491.3 km |
| Sangrur | Optimised | 2.5 t | 511.4 km |
| Four plants, moisture limits | Manual (nearest first) | 18.7 t | 321.6 km |
| Four plants, moisture limits | Deadline first | 10.7 t | 408.7 km |
| Four plants, moisture limits | Optimised | 0.0 t | 617.9 km |

The optimised schedules drive further because they collect more straw. Deadline first
does well on the first two days: it ties on five farms and comes close on Sangrur. On
the moisture day it leaves far more. Road
distance is estimated as straight-line distance times 1.3 on the Sangrur day.

### 500 random days

One good example proves little, so all three schedules also ran on 500 random simulated
days (7,109 lots). Every seed from 1 to 500 is included, and the page draws each day as one bar.

| Measure | Manual | Deadline first | Optimised |
|---|---|---|---|
| Straw left uncollected | 35.7% | 29.7% | 26.9% |
| Mean uncollected per day | 20.1 t | 16.7 t | 15.2 t |
| Buyers' minimum orders met | 72.5% | 80.7% | 89.8% |
| Buyer capacity used | 64.6% | 70.7% | 73.4% |
| Mean travel per day | 588.7 km | 659.7 km | 662.8 km |
| Travel per collected tonne | 16.24 km | 16.65 km | 16.10 km |

- Against manual, the optimiser left less straw on 473 days, the same on 27 and more on none.
  Mean gain: 4.9 t per day (95% bootstrap interval 4.6 to 5.3 t).
- Against deadline first, it left less on 359 days, the same on 141 and more on none.
  Mean gain: 1.6 t per day (1.4 to 1.7 t).
- 475 of 500 plans were proven best. The other 25 are the best found in the time limit.
- These figures describe our invented random days, not real farms. The manual side is
  a nearest-first rule, not a record of real dispatchers, and neither simple
  rule looks at minimum orders.

### 500 truck breakdowns

On each of the same 500 days, one random truck fails at the start of a random block.
Doing nothing means cancelling the rest of that truck's trips.

| Measure | Do nothing | Most straw | Keep farms |
|---|---|---|---|
| Mean uncollected per day (15.2 t without a breakdown) | 24.6 t | 22.4 t | 23.2 t |
| Lost straw won back | 0% | 24.0% | 14.8% |
| Farms dropped though their truck still works | 0% | 21.0% | 0% |
| Buyers' minimum orders met | 62.6% | 69.2% | 67.8% |
| Extra driving per day | 0 km | 32.8 km | 32.1 km |

- Saving the most straw means some small farms lose their pickup to heavier loads. The keep
  farms rule never does that but wins back less. The dispatcher chooses on the page.
- Most straw saves 2.3 t per breakdown (95% bootstrap interval 2.0 to 2.5 t). It beat doing
  nothing on 325 days, matched it on 175 and was worse on none.
- Keep farms saves 1.4 t (1.1 to 1.6 t). It beat doing nothing on 128 days, matched it on 372
  and was worse on none.

Repeat the tests from `backend` with `python -m app.benchmark` and
`python -m app.breakdown_benchmark` (one to two minutes each). Raw rows are in
[benchmark.csv](backend/results/benchmark.csv) and
[breakdowns.csv](backend/results/breakdowns.csv). Plans that reach the time limit can
differ slightly between computers.

## Setup

Requires Python 3.11 or newer.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
pytest
```

Compare the manual and optimised schedules for a simulated day (`five-farms` or `sangrur`):

```bash
cd backend
python -m app.report sangrur
```

Build the web page (needs Node.js 22 or newer), then start the server from the project folder:

```bash
npm --prefix frontend ci
npm --prefix frontend run build
cd backend
uvicorn app.main:app
```

Open http://127.0.0.1:8000 for the page or http://127.0.0.1:8000/docs for the API.

## Data

Farms, trucks, buyers and transactions are simulated. No real farmer data is used.

The satellite images are real: Copernicus Sentinel-2, read from Element 84's free Earth
Search catalogue, for a 5 km square near Sangrur. We keep the least hazy image in each ten
days, because the images' own cloud labels miss haze. The images are saved in
`backend/data/satellite`, so nothing is downloaded when the site runs. To download them
again:

```bash
pip install -r backend/requirements-satellite.txt
cd backend
python -m satellite.fetch_images
python -m satellite.outline_fields
```

Field outlines are computed, not surveyed, and we have no official borders to check them
against. Instead we hid each of the nine sharp dates in turn, outlined the fields from the
other eight, and measured how much greenness still varied inside them on the hidden date:
32% of all variation, against 49% for a square grid with the same number of pieces. Plots
under 0.2 ha are left out, and neighbours that are always farmed alike come out as one field.

Crop stages come from rules, not a trained model, because we have no ground-checked labels
to train or test one. A field counts as harvested only if it is both not green and dry.
When the two signs disagree, or the image is hazy, the stage is unknown. The rules use no
later images. See the hectares in each stage with `python -m app.stages`. The
satellite cannot tell when straw is ready to collect, so the farmer has to confirm it.

The rain forecast comes from [Open-Meteo](https://open-meteo.com) (CC BY 4.0), which needs no
key. Only the coordinates of the Sangrur area are sent. If the service refuses our server, the
visitor's browser asks it directly. We call a part of the day wet from a 50% chance and
0.5 mm, limits we chose ourselves.

## Limitations

- The Hindi and Punjabi were written with AI help and have not been checked by a native speaker.
- Farms in the planning days, trucks, buyers, the yard and all bookings are invented. No
  real farmer or buyer has used this.
- Crop stages and field outlines have not been checked on the ground. All fields are treated
  as paddy, from the season and region.
- One season, one 5 km square and ten images, 5 to 15 days apart. The newest image is hazy,
  so no stage is given for it.
- The limits in the stage rules were chosen after looking at this season, so they may not
  suit another year or place.
- Moisture levels are typed in or invented, not measured, and drying in the field is not
  modelled. Pickups from the crop map all assume 15%.
- Straw tonnes rest on assumed yield and baler figures.
- Distances are estimated as straight-line distance times 1.3 on map locations, not real
  road routes.
- A pickup plan covers a single day of four time blocks, with one trip per truck per block.
  Truck breakdown repair works on the simulated planning days only, not on pickup plans.
- The rain forecast is for the area, not one field. Rain advice changes no plan by itself.
- There are no logins or database. The pickup list, storage orders, baler
  bookings and the owner's calendar are kept only in one browser, so a farmer and a baler owner do not share them yet.

## AI contribution

This project is built with help from Claude (Anthropic), an AI coding assistant. It
helped with planning and design, and writes much of the code, tests and documentation.
udit-udit helps with the ideation and changes in the code, scope and priorities.

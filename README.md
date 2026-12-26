# AgriTrace

Shared scheduling and matching for crop residue collection.

**Problem statement:** HLT-WM-10, Crop residue collection scheduling
**Event:** HyperLearningTech Winter Hackathon '26 (solo entry)

## Problem

Farmers have a short window to clear crop residue after harvest. If buyers or
transport are unavailable at the right time, avoiding residue burning becomes
harder.

## Proposed solution

AgriTrace matches each straw lot to a buyer and a truck before the farmer's
deadline. It compares a manual nearest-first schedule with an optimised one and
reports uncollected tonnes and travel distance for both.

## Status

In development. Working so far:

- two simulated planning days with farms, trucks, buyer capacity and pickup windows
- a nearest-first schedule, used as the manual baseline
- an optimised schedule that picks truck, time block and buyer together (OR-Tools CP-SAT):
  fewest uncollected tonnes first, then shortest distance, then earliest finish
- a web API (FastAPI) that returns both schedules for a day as JSON
- an independent checker that rejects any schedule breaking a window, truck or buyer limit

## Results on simulated data

| Day | Schedule | Uncollected | Travel |
|---|---|---|---|
| Five farms | Manual (nearest first) | 6.0 t | 46.0 km |
| Five farms | Optimised | 0.0 t | 60.0 km |
| Sangrur | Manual (nearest first) | 11.0 t | 426.2 km |
| Sangrur | Optimised | 2.5 t | 511.4 km |

The optimised schedules drive further because they collect more straw. Road
distance is estimated as straight-line distance times 1.3 on the Sangrur day.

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

Start the API, then open http://127.0.0.1:8000/docs:

```bash
cd backend
uvicorn app.main:app --reload
```

## Data

Farms, trucks, buyers and transactions are simulated. No real farmer data is used.

## AI contribution

This project is built with substantial help from Claude (Anthropic), an AI coding
assistant. It helped with planning and design, and writes much of the code, tests
and documentation. udit-udit chose the problem, scope and priorities.

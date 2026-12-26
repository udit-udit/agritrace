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

In development. This section will list only features that work.

## Setup

Requires Python 3.11 or newer.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
pytest
```

## Data

Farms, trucks, buyers and transactions are simulated. No real farmer data is used.

## AI contribution

This project is built with substantial help from Claude (Anthropic), an AI coding
assistant. It helped with planning and design, and writes much of the code, tests
and documentation. udit-udit chose the problem, scope and priorities.

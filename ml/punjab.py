"""Does the U-Net also work on our own Punjab images? Run: python -m ml.punjab

The chips it learned from are from 2016. Here it runs on the 2026 images of the live map,
averaging its boundary score over the clear dates, and is put through the same test as
the outlines we use now: hide a date, outline from the others, and see how uniform the
outlines look on the hidden date, next to a square grid with as many pieces.
"""

import json

import numpy as np
from skimage.measure import label
from skimage.morphology import h_minima
from skimage.segmentation import watershed

from backend.satellite.fetch_images import FOLDER, band, search
from backend.satellite.outline_fields import (
    PIXEL_HECTARES, crop_land, drop_small, spread_left, square_grid, usable,
)

from .compare import RESULT, boundary_scores
from .dataset import BRIGHT, DATA

BANDS = ("red", "green", "blue", "nir")  # the order of the training chips
SAVED = DATA.parent / "punjab.npz"


def images(dates: list[dict]) -> np.ndarray:
    """(dates, bands, rows, columns) on the training scale; downloaded once."""
    if not SAVED.exists():
        scenes = {scene["id"]: scene for scene in search()}
        stack = [[band(scenes[d["scene"]], name) * 10_000 / BRIGHT for name in BANDS] for d in dates]
        np.savez_compressed(SAVED, images=np.array(stack, np.float32))
    with np.load(SAVED) as saved:
        return saved["images"]


def scores_of(stack: np.ndarray) -> np.ndarray:
    """Boundary scores for pictures of any size: the network halves three times, so pad to eights."""
    rows, columns = stack.shape[-2:]
    pad = ((0, 0), (0, -rows % 8), (0, -columns % 8))
    padded = [np.pad(picture, pad, mode="reflect") for picture in stack]
    return np.array(boundary_scores(padded))[:, :rows, :columns]


def outline(scores: np.ndarray, land: np.ndarray, depth: float) -> np.ndarray:
    height = scores.mean(axis=0)
    return drop_small(watershed(height, label(h_minima(height, depth)), mask=land))


def main() -> None:
    details = json.loads((FOLDER / "images.json").read_text())
    with np.load(FOLDER / "greenness.npz") as saved:
        ndvi = saved["ndvi"]
    land = crop_land(ndvi, [d["date"] for d in details["images"]])
    keep = usable(details["images"])
    scores = scores_of(images(details["images"])[keep])
    comparison = json.loads(RESULT.read_text())
    depth = comparison["methods"]["U-Net watershed"]["setting"]  # the one chosen on validation chips

    ours, grid = [], []
    for n, date in enumerate(keep):
        regions = outline(np.delete(scores, n, axis=0), land, depth)
        ours.append(spread_left(ndvi[date], regions))
        grid.append(spread_left(ndvi[date], square_grid(regions > 0, regions.max())))
    regions = outline(scores, land, depth)
    now = json.loads((FOLDER / "fields.json").read_text())
    comparison["punjab"] = {
        "unet": {
            "spread_left_fields": round(float(np.mean(ours)), 3),
            "spread_left_grid": round(float(np.mean(grid)), 3),
            "fields": int(regions.max()),
            "hectares": round(float((regions > 0).sum() * PIXEL_HECTARES)),
        },
        "current": {
            **now["check"],
            "fields": len(now["fields"]),
            "hectares": round(sum(f["hectares"] for f in now["fields"])),
        },
    }
    RESULT.write_text(json.dumps(comparison, indent=1) + "\n")
    print(json.dumps(comparison["punjab"], indent=1))


if __name__ == "__main__":
    main()

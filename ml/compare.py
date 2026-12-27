"""Which finds the labelled fields better: our U-Net, or the watershed we use now?

Run from the project folder, after training: python -m ml.compare

Both methods get the same single image of each chip and end in the same watershed. They
differ only in where the edges come from: jumps in greenness, or the U-Net's boundary
score. A square grid that never looks at the image is the control. Each method has one
setting, chosen on the validation chips; the test chips are then scored once.

Most pixels are not labelled, so only labelled fields are scored: for each one we take
the found region that overlaps it most. Labelled boundary pixels are left out of the
count, because a found region has no border strip of its own.

The live map uses ten dates, not one, so these figures are not its accuracy.
"""

import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from skimage.measure import label
from skimage.morphology import h_minima
from skimage.segmentation import watershed

from backend.satellite.outline_fields import MIN_HECTARES, PIXEL_HECTARES, drop_small, edge_height

from .dataset import BOUNDARY, BRIGHT, DATA, FIELD, chips, load

HERE = Path(__file__).resolve().parent
WEIGHTS = HERE / "runs" / "best.pt"
RESULT = HERE / "results" / "comparison.json"
SETTINGS = {
    "greenness watershed": (0.04, 0.08, 0.16, 0.32, 0.64),  # shallowest valley that makes a field
    "U-Net watershed": (0.02, 0.05, 0.1, 0.2, 0.35),  # same, on a 0 to 1 boundary score
    "square grid": (5, 7, 10, 14, 20),  # side of a square, in pixels
}
MATCH = 0.5  # a field counts as found from this overlap


def flood(height: np.ndarray, depth: float) -> np.ndarray:
    return drop_small(watershed(height, label(h_minima(height, depth))))


def grid(shape: tuple[int, int], side: int) -> np.ndarray:
    row, column = np.indices(shape) // side
    return drop_small(row * shape[1] + column + 1)


def greenness(image: np.ndarray) -> np.ndarray:
    """NDVI in hundredths from a chip's bands (red, green, blue, near-infrared)."""
    red, nir = image[0], image[3]
    return 100 * (nir - red) / np.maximum(nir + red, 1e-6)


def labelled_fields(mask: np.ndarray) -> np.ndarray:
    """Each labelled field numbered; specks too small for either method are left out."""
    return drop_small(label(mask == FIELD, connectivity=1))


def score(regions: np.ndarray, mask: np.ndarray) -> list[tuple[float, float]]:
    """For every labelled field: overlap (IoU) and area error of the region that fits it best."""
    truth = labelled_fields(mask)
    counted = mask != BOUNDARY
    result = []
    for number in range(1, truth.max() + 1):
        field = truth == number
        inside = np.bincount(regions[field], minlength=1)
        inside[0] = 0  # pixels that belong to no region
        if not inside.any():
            result.append((0.0, 1.0))
            continue
        found = (regions == inside.argmax()) & counted
        overlap = (found & field).sum()
        result.append((
            float(overlap / (found | field).sum()),
            float(abs(int(found.sum()) - int(field.sum())) / field.sum()),
        ))
    return result


def one_chip(job: tuple[str, float, np.ndarray, np.ndarray]) -> list[tuple[float, float]]:
    method, setting, layer, mask = job
    if method == "square grid":
        return score(grid(mask.shape, int(setting)), mask)
    height = edge_height(layer[None]) if method == "greenness watershed" else layer
    return score(flood(height, setting), mask)


def boundary_scores(images: list[np.ndarray]) -> list[np.ndarray]:
    """The U-Net's chance, at every pixel, of standing on a field boundary."""
    import torch

    from .unet import UNet

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    model = UNet()
    model.load_state_dict(torch.load(WEIGHTS, map_location="cpu", weights_only=True))
    model.to(device).eval()
    result = []
    with torch.no_grad():
        for start in range(0, len(images), 16):
            batch = torch.from_numpy(np.stack(images[start:start + 16])).to(device)
            result += list(model(batch).softmax(1)[:, 1].cpu().numpy())
    return result


def read(split: str) -> tuple[dict[str, list[np.ndarray]], list[np.ndarray]]:
    """What each method looks at, and the labels, for every chip of a split."""
    pairs = [load(name, DATA) for name in chips(split)]
    images, masks = [i for i, _ in pairs], [m for _, m in pairs]
    layers = {
        "greenness watershed": [greenness(i) for i in images],
        "U-Net watershed": boundary_scores(images),
        "square grid": [None] * len(images),
    }
    return layers, masks


def run(pool, method: str, setting: float, layers, masks) -> list[list[tuple[float, float]]]:
    jobs = [(method, setting, layer, mask) for layer, mask in zip(layers[method], masks)]
    return list(pool.map(one_chip, jobs, chunksize=8))


def summary(per_chip: list[list[tuple[float, float]]]) -> dict:
    iou, area = np.array([field for chip in per_chip for field in chip]).T
    return {
        "mean_iou": round(float(iou.mean()), 3),
        "found_share": round(float((iou >= MATCH).mean()), 3),
        "median_area_error": round(float(np.median(area)), 3),
    }


def difference_range(first, second, draws: int = 2000) -> list[float]:
    """95% range of the gain in mean IoU, drawing whole chips again and again."""
    gain = np.array([sum(a[0] - b[0] for a, b in zip(x, y)) for x, y in zip(first, second)])
    count = np.array([len(x) for x in first])
    picks = np.random.default_rng(7).integers(0, len(gain), (draws, len(gain)))
    means = gain[picks].sum(1) / count[picks].sum(1)
    return [round(float(v), 3) for v in np.percentile(means, (2.5, 97.5))]


def main() -> None:
    val_layers, val_masks = read("val")
    test_layers, test_masks = read("test")
    result = {"bright": BRIGHT, "min_hectares": MIN_HECTARES, "pixel_hectares": PIXEL_HECTARES, "methods": {}}
    per_chip = {}
    with ProcessPoolExecutor(6) as pool:
        for method, settings in SETTINGS.items():
            tried = {s: summary(run(pool, method, s, val_layers, val_masks))["mean_iou"] for s in settings}
            best = max(tried, key=tried.get)
            per_chip[method] = run(pool, method, best, test_layers, test_masks)
            result["methods"][method] = {"setting": best, "val_mean_iou": tried, "test": summary(per_chip[method])}
            print(method, result["methods"][method], flush=True)
    result["test_chips"] = len(test_masks)
    result["test_fields"] = sum(len(chip) for chip in per_chip["square grid"])
    result["unet_gain_mean_iou_95"] = difference_range(per_chip["U-Net watershed"], per_chip["greenness watershed"])
    RESULT.write_text(json.dumps(result, indent=1) + "\n")
    print(result["test_fields"], "fields; U-Net minus watershed, 95%:", result["unet_gain_mean_iou_95"])


if __name__ == "__main__":
    main()

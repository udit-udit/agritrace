"""Count what is labelled before training anything on it.

Run from the project folder: python -m ml.check_labels
"""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from .dataset import BACKGROUND, BOUNDARY, DATA, FIELD, SPLITS, UNLABELLED, chips, load

RESULT = Path(__file__).resolve().parent / "results" / "labels.json"
NAMES = {BACKGROUND: "background", FIELD: "field", BOUNDARY: "boundary", UNLABELLED: "unlabelled"}


def count(names: list[str], data: Path = DATA) -> dict:
    """Pixels of each class over some chips."""
    with ThreadPoolExecutor(8) as pool:
        per_chip = list(pool.map(lambda name: np.bincount(load(name, data)[1].ravel(), minlength=4), names))
    total = np.sum(per_chip, axis=0)
    return {"chips": len(names), "pixels": {NAMES[value]: int(total[value]) for value in NAMES}}


def main() -> None:
    result = {split: count(chips(split)) for split in SPLITS}
    RESULT.parent.mkdir(exist_ok=True)
    RESULT.write_text(json.dumps(result, indent=1) + "\n")
    for split, row in result.items():
        total = sum(row["pixels"].values())
        shares = ", ".join(f"{name} {pixels / total:.2%}" for name, pixels in row["pixels"].items())
        print(f"{split:6}{row['chips']:5} chips: {shares}")


if __name__ == "__main__":
    main()

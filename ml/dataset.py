"""The labelled chips our U-Net learns from: Fields of The World, India (CC-BY-4.0).

Each chip is 256 x 256 pixels of Sentinel-2 at about 10 m, in four bands (red, green,
blue, near-infrared), with a mask that says what each pixel is:

    1  inside a field
    2  the boundary of a field
    3  not labelled, so it must not count for or against the model

The mask also allows 0 for "not a field", but India has none. See check_labels.py.
"""

from pathlib import Path

import numpy as np
import pyarrow.parquet as parquet
import rasterio

DATA = Path(__file__).resolve().parent / "data" / "india"
SPLITS = ("train", "val", "test")
BACKGROUND, FIELD, BOUNDARY, UNLABELLED = 0, 1, 2, 3
BRIGHT = 3000.0  # stored value that becomes 1.0; the scale this dataset is usually used with


def chips(split: str, data: Path = DATA) -> list[str]:
    """Names of the chips of one split that have both an image and a mask."""
    if split not in SPLITS:
        raise ValueError(f"Split must be one of {SPLITS}")
    table = parquet.read_table(data / "chips_india.parquet").to_pydict()
    return sorted(
        name
        for name, part in zip(table["aoi_id"], table["split"])
        if part == split and image_path(name, data).exists() and mask_path(name, data).exists()
    )


def image_path(name: str, data: Path = DATA) -> Path:
    return data / "s2_images" / "window_a" / f"{name}.tif"


def mask_path(name: str, data: Path = DATA) -> Path:
    return data / "label_masks" / "semantic_3class" / f"{name}.tif"


def scale(image: np.ndarray) -> np.ndarray:
    """Stored band values to the numbers the network sees."""
    return (image / BRIGHT).astype(np.float32)


def load(name: str, data: Path = DATA) -> tuple[np.ndarray, np.ndarray]:
    """One chip: the image as (4, rows, columns) and the mask as (rows, columns)."""
    with rasterio.open(image_path(name, data)) as source:
        image = scale(source.read())
    with rasterio.open(mask_path(name, data)) as source:
        mask = source.read(1)
    return image, mask

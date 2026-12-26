"""Find field outlines in the satellite images with a watershed.

Run from the backend folder: python -m satellite.outline_fields

Neighbouring fields are cut and sown on different days, so the border between them
shows as a jump in greenness on at least some dates. We add up those jumps over the
season to get an "edge height" map, then flood it like rain filling valleys: each
valley becomes one field, and water from two valleys meets on the ridge between them.
Neighbours that are always managed alike cannot be told apart and come out as one field.
Writes data/satellite/fields.json.
"""

import json

import numpy as np
from rasterio.features import shapes
from rasterio.transform import from_origin
from rasterio.warp import transform
from skimage.filters import gaussian, sobel
from skimage.measure import approximate_polygon, label
from skimage.morphology import h_minima
from skimage.segmentation import watershed

from .fetch_images import FOLDER, LAT_LON, NO_VALUE, PIXEL_M, UTM

MAX_HAZE = 0.08  # hazier images are left out: their edges are washed out
GREEN_PEAK = 60  # crops reach this NDVI (hundredths) before mid-October
TREE_LOW = 38  # fields fall below this after harvest; trees and canal banks do not
MIN_VALLEY = 0.08  # shallower dips are noise; this value did best on hidden dates, see hidden_date_check
MIN_HECTARES = 0.2
PIXEL_HECTARES = PIXEL_M**2 / 10_000
SMOOTH_PX = 0.8  # straightens the pixel staircase along field edges


def usable(images: list[dict]) -> list[int]:
    return [i for i, image in enumerate(images) if image["haze"] <= MAX_HAZE]


def crop_land(ndvi: np.ndarray, dates: list[str]) -> np.ndarray:
    """Pixels that were green before harvest and bare after it. Removes villages, roads and trees."""
    before = [i for i, d in enumerate(dates) if d < "2026-10-15"]
    after = [i for i, d in enumerate(dates) if "2026-10-20" < d < "2026-12-01"]
    return (ndvi[before].max(axis=0) >= GREEN_PEAK) & (ndvi[after].min(axis=0) <= TREE_LOW)


def edge_height(ndvi: np.ndarray) -> np.ndarray:
    """How strongly greenness jumps at each pixel, combined over all dates.

    Each date is divided by its own typical jump, so one high-contrast date cannot
    drown out the rest.
    """
    total = np.zeros(ndvi.shape[1:])
    for picture in ndvi:
        jump = sobel(gaussian(picture.astype(float), 0.5, preserve_range=True))
        total += (jump / np.percentile(jump, 90)) ** 2
    return np.sqrt(total / len(ndvi))


def outline(ndvi: np.ndarray, land: np.ndarray) -> np.ndarray:
    """A numbered map: 0 is not a field, every other number is one field."""
    height = edge_height(ndvi)
    valleys = label(h_minima(height, MIN_VALLEY))
    return drop_small(watershed(height, valleys, mask=land))


def drop_small(regions: np.ndarray) -> np.ndarray:
    pixels = np.bincount(regions.ravel())
    keep = pixels * PIXEL_HECTARES >= MIN_HECTARES
    keep[0] = False
    return np.where(keep, np.cumsum(keep), 0)[regions]


def spread_left(values: np.ndarray, regions: np.ndarray) -> float:
    """Share of all greenness differences that remain inside the regions. 0 is perfect."""
    inside = regions > 0
    region, value = regions[inside], values[inside].astype(float)
    count = np.maximum(np.bincount(region), 1)
    mean = np.bincount(region, value) / count
    return float(((value - mean[region]) ** 2).sum() / ((value - value.mean()) ** 2).sum())


def square_grid(land: np.ndarray, pieces: int) -> np.ndarray:
    side = max(1, round((land.sum() / pieces) ** 0.5))
    row, column = np.indices(land.shape) // side
    return np.where(land, row * land.shape[1] + column + 1, 0)


def hidden_date_check(ndvi: np.ndarray, land: np.ndarray) -> dict:
    """Hide each date in turn, outline from the rest, and see if fields look uniform on it.

    We have no surveyed borders to compare with. Smaller pieces always look more uniform,
    so the fair comparison is a square grid with the same number of pieces.
    """
    ours, grid = [], []
    for hidden in range(len(ndvi)):
        regions = outline(np.delete(ndvi, hidden, axis=0), land)
        ours.append(spread_left(ndvi[hidden], regions))
        grid.append(spread_left(ndvi[hidden], square_grid(regions > 0, regions.max())))
    return {
        "spread_left_fields": round(float(np.mean(ours)), 3),
        "spread_left_grid": round(float(np.mean(grid)), 3),
    }


def to_lat_lon(points: list[tuple[float, float]]) -> list[list[float]]:
    lon, lat = transform(UTM, LAT_LON, *zip(*points))
    return [[round(a, 6), round(b, 6)] for a, b in zip(lat, lon)]


def describe(regions: np.ndarray, ndvi: np.ndarray, ndmi: np.ndarray, west: float, north: float) -> list[dict]:
    """Outline, area and the middle greenness and moisture on every date, for each field."""
    pixels = np.bincount(regions.ravel())
    grid = from_origin(west, north, PIXEL_M, PIXEL_M)
    corners = {
        int(number): approximate_polygon(np.array(shape["coordinates"][0]), SMOOTH_PX * PIXEL_M)
        for shape, number in shapes(regions.astype(np.int32), mask=regions > 0, transform=grid)
    }

    def history(stack: np.ndarray, inside: np.ndarray) -> list[int | None]:
        values = np.where(stack == NO_VALUE, np.nan, stack)[:, inside]
        return [None if np.isnan(v).mean() > 0.5 else round(float(np.nanmedian(v))) for v in values]

    order = np.argsort(regions.ravel(), kind="stable")
    members = np.split(order, np.cumsum(pixels)[:-1])
    flat_ndvi, flat_ndmi = ndvi.reshape(len(ndvi), -1), ndmi.reshape(len(ndmi), -1)
    return [
        {
            "id": f"F{number:04d}",
            "hectares": round(float(pixels[number] * PIXEL_HECTARES), 2),
            "outline": to_lat_lon([tuple(p) for p in corners[number][:-1]]),
            "ndvi": history(flat_ndvi, members[number]),
            "ndmi": history(flat_ndmi, members[number]),
        }
        for number in range(1, regions.max() + 1)
    ]


def main() -> None:
    details = json.loads((FOLDER / "images.json").read_text())
    with np.load(FOLDER / "greenness.npz") as saved:
        ndvi, ndmi = saved["ndvi"], saved["ndmi"]
    sharp = ndvi[usable(details["images"])]
    land = crop_land(ndvi, [image["date"] for image in details["images"]])
    regions = outline(sharp, land)
    west, _, _, north = details["utm_bounds"]
    fields = describe(regions, ndvi, ndmi, west, north)
    check = hidden_date_check(sharp, land)
    rows = ",\n".join(json.dumps(field, separators=(",", ":")) for field in fields)
    (FOLDER / "fields.json").write_text(f'{{"check": {json.dumps(check)},\n"fields": [\n{rows}\n]}}\n')
    size = [field["hectares"] for field in fields]
    print(f"{len(fields)} fields, {sum(size):.0f} ha in total, middle size {np.median(size):.2f} ha")
    print("Greenness spread left inside, on hidden dates:", check)


if __name__ == "__main__":
    main()

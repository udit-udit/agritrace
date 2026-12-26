"""Download real Sentinel-2 satellite images of farmland near Sangrur, Punjab.

Run from the backend folder: python -m satellite.fetch_images

Images come from the free Earth Search catalogue, which needs no login. Only the
pixels inside our small square are read, so each image is a few hundred KB, not 1 GB.
The least hazy image in each ten-day period is kept and written to data/satellite/:

    greenness.npz   how green (NDVI) and how moist (NDMI) each 10 m pixel is, per date
    <date>.jpg      the same square in natural colour, for the web map
    images.json     dates, map corners, haze level and the source of each image
"""

import json
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.crs import CRS
from rasterio.enums import Resampling
from rasterio.errors import RasterioIOError
from rasterio.transform import array_bounds, from_origin
from rasterio.warp import calculate_default_transform, reproject, transform, transform_bounds
from rasterio.windows import from_bounds

CATALOGUE = "https://earth-search.aws.element84.com/v1/search"
FOLDER = Path(__file__).resolve().parents[1] / "data" / "satellite"

CENTRE = (30.300, 75.800)  # latitude, longitude: farmland north-west of Sangrur town
SIZE_PX = 500  # 500 pixels of 10 m, so 5 km a side
PIXEL_M = 10
SEASON = (date(2026, 8, 1), date(2026, 12, 25))
PERIOD_DAYS = 10
MIN_CLEAR = 0.9

UTM = CRS.from_epsg(32643)  # the metre grid these images are delivered on
WEB = CRS.from_epsg(3857)  # the grid web maps draw on
LAT_LON = CRS.from_epsg(4326)

# Give up on a stalled download and try again, instead of waiting for ever.
TRIES = 4
NETWORK = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "GDAL_HTTP_CONNECTTIMEOUT": 10,
    "GDAL_HTTP_TIMEOUT": 40,
    "GDAL_HTTP_MAX_RETRY": 4,
    "GDAL_HTTP_RETRY_DELAY": 1,
    "GDAL_HTTP_RETRY_CODES": "ALL",
}

# Scene classes that show the ground: plants, bare soil, water, unclassified.
# The rest are missing data, shadow, cloud, haze and snow.
CLEAR_CLASSES = (4, 5, 6, 7)
NO_VALUE = -128


def square_bounds() -> tuple[float, float, float, float]:
    """West, south, east, north of the square in metres, on the 20 m pixel grid."""
    (x,), (y,) = transform(LAT_LON, UTM, [CENTRE[1]], [CENTRE[0]])
    half = SIZE_PX * PIXEL_M // 2
    west, south = round((x - half) / 20) * 20, round((y - half) / 20) * 20
    return west, south, west + 2 * half, south + 2 * half


def search() -> list[dict]:
    query = {
        "collections": ["sentinel-2-l2a"],
        "intersects": {"type": "Point", "coordinates": [CENTRE[1], CENTRE[0]]},
        "datetime": f"{SEASON[0]}T00:00:00Z/{SEASON[1]}T23:59:59Z",
        "limit": 200,
    }
    request = urllib.request.Request(
        CATALOGUE, json.dumps(query).encode(), {"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=60) as reply:
        return sorted(json.load(reply)["features"], key=lambda f: f["properties"]["datetime"])


def read_square(scene: dict, name: str, bands: int | list[int] = 1) -> np.ndarray:
    """Part of one image file, cut to our square and drawn on 10 m pixels."""
    shape = (SIZE_PX, SIZE_PX) if isinstance(bands, int) else (len(bands), SIZE_PX, SIZE_PX)
    for attempt in range(1, TRIES + 1):
        try:
            with rasterio.Env(**NETWORK), rasterio.open(scene["assets"][name]["href"]) as file:
                window = from_bounds(*square_bounds(), transform=file.transform)
                return file.read(bands, window=window, out_shape=shape, boundless=True, fill_value=0)
        except RasterioIOError:
            if attempt == TRIES:
                raise
            time.sleep(attempt)


def clear_pixels(classes: np.ndarray) -> np.ndarray:
    return np.isin(classes, CLEAR_CLASSES)


def reflectance(raw: np.ndarray, offset_applied: bool) -> np.ndarray:
    """Stored numbers to the share of sunlight reflected, 0 to 1."""
    return np.clip(raw.astype(float) / 10_000 - (0 if offset_applied else 0.1), 0, None)


def band(scene: dict, name: str) -> np.ndarray:
    applied = scene["properties"].get("earthsearch:boa_offset_applied", False)
    return reflectance(read_square(scene, name), applied)


def index(a: np.ndarray, b: np.ndarray, clear: np.ndarray) -> np.ndarray:
    """(a - b) / (a + b) in hundredths, or NO_VALUE where the ground cannot be seen."""
    total = a + b
    seen = clear & (total > 0)
    value = np.divide(a - b, total, out=np.zeros_like(total), where=seen)
    return np.where(seen, np.round(100 * value), NO_VALUE).astype(np.int8)


def haze_level(blue: np.ndarray) -> float:
    """How bright the darkest ground looks in blue light, where haze shows most.

    The image's own cloud labels miss haze and smoke, but these wash out greenness
    and could make a green field look harvested.
    """
    return float(np.percentile(blue, 5))


@dataclass(frozen=True)
class Candidate:
    day: date
    clear: float  # share of the square not under cloud or shadow
    haze: float
    scene: dict


def best_per_period(candidates: list[Candidate]) -> list[Candidate]:
    """The least hazy image of each ten days, if at least 90% of the square is visible."""
    best: dict[int, Candidate] = {}
    for image in candidates:
        period = (image.day - SEASON[0]).days // PERIOD_DAYS
        if image.clear >= MIN_CLEAR and (period not in best or image.haze < best[period].haze):
            best[period] = image
    return [best[period] for period in sorted(best)]


def save_photo(scene: dict, day: date) -> list[list[float]]:
    """Save the natural-colour picture on the web map's grid and return its corners."""
    bounds = square_bounds()
    source = from_origin(bounds[0], bounds[3], PIXEL_M, PIXEL_M)
    colours = read_square(scene, "visual", [1, 2, 3])
    target, width, height = calculate_default_transform(UTM, WEB, SIZE_PX, SIZE_PX, *bounds)
    photo = np.zeros((3, height, width), np.uint8)
    reproject(
        colours, photo, src_transform=source, src_crs=UTM, dst_transform=target, dst_crs=WEB,
        resampling=Resampling.bilinear,
    )
    Image.fromarray(photo.transpose(1, 2, 0)).save(FOLDER / f"{day}.jpg", quality=85)
    west, south, east, north = transform_bounds(WEB, LAT_LON, *array_bounds(height, width, target))
    return [[round(south, 6), round(west, 6)], [round(north, 6), round(east, 6)]]


def inspect(scene: dict) -> Candidate:
    clear = float(clear_pixels(read_square(scene, "scl")).mean())
    haze = haze_level(band(scene, "blue")) if clear >= MIN_CLEAR else 1.0
    return Candidate(date.fromisoformat(scene["properties"]["datetime"][:10]), clear, haze, scene)


def prepare(image: Candidate) -> tuple[np.ndarray, np.ndarray, list]:
    scene = image.scene
    clear = clear_pixels(read_square(scene, "scl"))
    red, nir, swir = (band(scene, name) for name in ("red", "nir", "swir16"))
    return index(nir, red, clear), index(nir, swir, clear), save_photo(scene, image.day)


def main() -> None:
    FOLDER.mkdir(parents=True, exist_ok=True)
    for old in FOLDER.glob("*.jpg"):
        old.unlink()
    scenes = search()
    with ThreadPoolExecutor(8) as pool:
        candidates = list(pool.map(inspect, scenes))
        chosen = best_per_period(candidates)
        ready = list(pool.map(prepare, chosen))
    print(f"{len(scenes)} images found, {len(chosen)} kept")

    np.savez_compressed(
        FOLDER / "greenness.npz",
        ndvi=np.stack([ndvi for ndvi, _, _ in ready]),
        ndmi=np.stack([ndmi for _, ndmi, _ in ready]),
    )
    details = {
        "source": "Copernicus Sentinel-2 L2A, from Element 84 Earth Search on AWS",
        "corners": ready[0][2],
        "utm_bounds": square_bounds(),
        "images": [
            {
                "date": str(image.day),
                "scene": image.scene["id"],
                "clear_pct": round(100 * image.clear, 1),
                "haze": round(image.haze, 3),
            }
            for image in chosen
        ],
    }
    (FOLDER / "images.json").write_text(json.dumps(details, indent=2) + "\n")
    for image, (ndvi, _, _) in zip(chosen, ready):
        average = ndvi[ndvi != NO_VALUE].mean() / 100
        print(f"{image.day} {image.clear:.0%} clear, haze {image.haze:.3f}, average NDVI {average:.2f}")


if __name__ == "__main__":
    main()

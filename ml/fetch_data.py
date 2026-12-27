"""Download the India part of Fields of The World, the labelled data our U-Net learns from.

Fields of The World (Kerner Lab), India subset, CC-BY-4.0:
https://source.coop/kerner-lab/fields-of-the-world

Only the monsoon-season images (July to November, paddy time) and the three-class masks
are fetched, about 1.2 GB, into ml/data, which is not committed.

Run from the project folder: python -m ml.fetch_data
"""

import re
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

BASE = "https://data.source.coop/kerner-lab/fields-of-the-world/"
DATA = Path(__file__).resolve().parent / "data"
WANTED = ("india/chips_india.parquet", "india/s2_images/window_a/", "india/label_masks/semantic_3class/")
THREADS = 12
TRIES = 4


def read(url: str) -> bytes:
    for attempt in range(1, TRIES + 1):
        try:
            with urllib.request.urlopen(url, timeout=60) as reply:
                return reply.read()
        except OSError:
            if attempt == TRIES:
                raise
            time.sleep(2 * attempt)


def listing() -> list[tuple[str, int]]:
    """Every file of the India subset, with its size in bytes."""
    files, token = [], None
    while True:
        query = {"list-type": "2", "prefix": "india", "max-keys": "1000"}
        if token:
            query["continuation-token"] = token
        page = read(f"{BASE}?{urllib.parse.urlencode(query)}").decode()
        found = re.findall(r"<Key>fields-of-the-world/(.*?)</Key>.*?<Size>(\d+)</Size>", page)
        files += [(name, int(size)) for name, size in found]
        more = re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", page)
        if not more:
            return files
        token = more.group(1)


def fetch(file: tuple[str, int]) -> None:
    name, size = file
    target = DATA / name
    if target.exists() and target.stat().st_size == size:
        return  # already here, so an interrupted run can simply be started again
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".part")
    partial.write_bytes(read(BASE + name))
    partial.replace(target)


def main() -> None:
    files = [f for f in listing() if f[0].startswith(WANTED)]
    print(f"{len(files)} files, {sum(size for _, size in files) / 1e9:.2f} GB")
    with ThreadPoolExecutor(THREADS) as pool:
        for done, _ in enumerate(pool.map(fetch, files), 1):
            if done % 500 == 0:
                print(f"{done}/{len(files)}", flush=True)
    print("done")


if __name__ == "__main__":
    main()

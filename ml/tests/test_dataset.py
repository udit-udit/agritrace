"""The chip loader and label count, on two tiny made-up chips. No download needed."""

import pytest

np = pytest.importorskip("numpy")
rasterio = pytest.importorskip("rasterio")
pa = pytest.importorskip("pyarrow")
parquet = pytest.importorskip("pyarrow.parquet")

from ml.check_labels import count  # noqa: E402
from ml.dataset import chips, image_path, load, mask_path  # noqa: E402


def write(path, array, dtype):
    path.parent.mkdir(parents=True, exist_ok=True)
    bands, rows, columns = array.shape
    with rasterio.open(path, "w", driver="GTiff", count=bands, height=rows, width=columns, dtype=dtype,
                       crs="EPSG:4326", transform=rasterio.transform.from_origin(75, 30, 0.0001, 0.0001)) as out:
        out.write(array.astype(dtype))


@pytest.fixture
def data(tmp_path):
    for name in ("a", "b"):
        write(image_path(name, tmp_path), np.full((4, 4, 4), 1500), "uint16")
        write(mask_path(name, tmp_path), np.array([[[1, 1, 2, 3]] * 4]), "uint8")
    parquet.write_table(pa.table({"aoi_id": ["a", "b", "c"], "split": ["train", "test", "train"]}),
                        tmp_path / "chips_india.parquet")
    return tmp_path


def test_only_chips_with_both_files_are_used(data):
    assert chips("train", data) == ["a"]  # "c" is listed but has no files


def test_an_unknown_split_is_refused(data):
    with pytest.raises(ValueError):
        chips("training", data)


def test_image_is_scaled_and_mask_is_kept(data):
    image, mask = load("a", data)
    assert image.shape == (4, 4, 4) and image.dtype == np.float32
    assert image[0, 0, 0] == pytest.approx(0.5)
    assert mask.tolist()[0] == [1, 1, 2, 3]


def test_classes_are_counted(data):
    assert count(["a", "b"], data) == {
        "chips": 2, "pixels": {"background": 0, "field": 16, "boundary": 8, "unlabelled": 8},
    }

"""The network's shapes and the training pieces, on tiny made-up pictures."""

import pytest

torch = pytest.importorskip("torch")
pytest.importorskip("rasterio")

from ml.train import IGNORE, augment, boundary_counts, loss_of, targets  # noqa: E402
from ml.unet import UNet  # noqa: E402

WEIGHTS = torch.tensor([1.0, 1.0])


def test_two_scores_for_every_pixel():
    model = UNet().eval()
    with torch.no_grad():
        assert model(torch.zeros(1, 4, 64, 64)).shape == (1, 2, 64, 64)
    assert sum(p.numel() for p in model.parameters()) < 2_000_000


def test_unlabelled_pixels_are_ignored():
    assert targets(torch.tensor([1, 2, 3, 0])).tolist() == [0, 1, IGNORE, IGNORE]
    target = torch.tensor([[[0, 1, IGNORE]]])
    scores = torch.tensor([[[[2.0, 0.0, 9.0]], [[0.0, 2.0, -9.0]]]])
    changed = scores.clone()
    changed[..., 2] = torch.tensor([-9.0, 9.0]).view(2, 1)  # only the unlabelled pixel differs
    assert loss_of(scores, target, WEIGHTS) == pytest.approx(loss_of(changed, target, WEIGHTS).item())


def test_right_answers_cost_less_than_wrong_ones():
    target = torch.tensor([[[0, 1]]])
    right = torch.tensor([[[[5.0, 0.0]], [[0.0, 5.0]]]])
    assert loss_of(right, target, WEIGHTS) < loss_of(right.flip(1), target, WEIGHTS)


def test_picture_and_labels_turn_together():
    image = torch.arange(16.0).view(1, 1, 4, 4)
    for _ in range(20):
        turned, labels = augment(image, image[:, 0].clone())
        assert torch.equal(turned[:, 0], labels)


def test_boundary_overlap_counted_by_hand():
    target = torch.tensor([[[1, 1, 0, IGNORE]]])
    boundary_score = torch.tensor([1.0, -1.0, 1.0, 1.0])  # found, missed, false, unlabelled
    scores = torch.stack([torch.zeros(4), boundary_score]).view(1, 2, 1, 4)
    assert boundary_counts(scores, target).tolist() == [1, 3]

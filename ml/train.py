"""Train the boundary U-Net on the training chips and keep the best on the validation chips.

Run from the project folder: python -m ml.train

The test chips are never read here.
"""

import argparse
import json
import random
import time
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from .dataset import BOUNDARY, BRIGHT, DATA, FIELD, chips, load
from .unet import UNet

RUNS = Path(__file__).resolve().parent / "runs"
HISTORY = Path(__file__).resolve().parent / "results" / "training.json"
IGNORE = -100
SEED = 7


def targets(mask: torch.Tensor) -> torch.Tensor:
    """Dataset values to class numbers; unlabelled pixels are ignored by the loss."""
    result = torch.full_like(mask, IGNORE, dtype=torch.long)
    result[mask == FIELD] = 0
    result[mask == BOUNDARY] = 1
    return result


def loss_of(scores: torch.Tensor, target: torch.Tensor, weights: torch.Tensor) -> torch.Tensor:
    """Cross-entropy pixel by pixel, plus Dice on the overlap of the boundary shape."""
    entropy = F.cross_entropy(scores, target, weight=weights, ignore_index=IGNORE)
    known = target != IGNORE
    boundary = scores.softmax(1)[:, 1] * known
    truth = (target == 1).float()
    dice = 1 - (2 * (boundary * truth).sum() + 1) / (boundary.sum() + truth.sum() + 1)
    return entropy + dice


def augment(image: torch.Tensor, target: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """One of the 8 turns and flips, the same for the picture and its labels."""
    turns = random.randrange(4)
    image, target = torch.rot90(image, turns, (-2, -1)), torch.rot90(target, turns, (-2, -1))
    if random.random() < 0.5:
        image, target = image.flip(-1), target.flip(-1)
    return image, target


def boundary_counts(scores: torch.Tensor, target: torch.Tensor) -> np.ndarray:
    """Pixels where predicted and labelled boundary agree, and where either says boundary."""
    known = target != IGNORE
    found = (scores.argmax(1) == 1) & known
    truth = target == 1
    return np.array([int((found & truth).sum()), int((found | truth).sum())])


def read_split(split: str, limit: int | None = None) -> tuple[torch.Tensor, torch.Tensor]:
    """All chips of a split, held in memory in a compact form."""
    pairs = [load(name, DATA) for name in chips(split)[:limit]]
    images = torch.from_numpy(np.stack([image for image, _ in pairs])).half()
    masks = torch.from_numpy(np.stack([mask for _, mask in pairs]))
    return images, masks


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--rate", type=float, default=0.001)
    args = parser.parse_args()
    torch.manual_seed(SEED)
    random.seed(SEED)
    device = "mps" if torch.backends.mps.is_available() else "cpu"

    images, masks = read_split("train")
    val_images, val_masks = read_split("val")
    sample = images[::4].float()
    mean, std = sample.mean((0, 2, 3)).tolist(), sample.std((0, 2, 3)).tolist()
    counts = torch.tensor([(masks == FIELD).sum(), (masks == BOUNDARY).sum()], dtype=torch.float)
    weights = (counts.sum() / (2 * counts)).to(device)  # the rarer boundary counts for more

    model = UNet(mean, std).to(device)
    optimiser = torch.optim.Adam(model.parameters(), lr=args.rate)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimiser, args.epochs)
    print(f"{sum(p.numel() for p in model.parameters()):,} weights on {device}, "
          f"{len(images)} training and {len(val_images)} validation chips", flush=True)

    RUNS.mkdir(exist_ok=True)
    best, history = 0.0, []
    for epoch in range(1, args.epochs + 1):
        started = time.time()
        model.train()
        total = 0.0
        order = torch.randperm(len(images))
        for batch in order.split(args.batch):
            image = images[batch].to(device).float()
            image, target = augment(image, targets(masks[batch].to(device)))
            loss = loss_of(model(image), target, weights)
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
            total += loss.item() * len(batch)
        schedule.step()

        model.eval()
        agreed = np.zeros(2)
        with torch.no_grad():
            for start in range(0, len(val_images), args.batch):
                scores = model(val_images[start:start + args.batch].to(device).float())
                agreed += boundary_counts(scores, targets(val_masks[start:start + args.batch].to(device)))
        iou = float(agreed[0] / max(agreed[1], 1))
        history.append({"epoch": epoch, "loss": round(total / len(images), 4), "val_boundary_iou": round(iou, 4)})
        HISTORY.write_text(json.dumps({"seed": SEED, "bright": BRIGHT, "epochs": history}, indent=1) + "\n")
        if iou > best:
            best = iou
            torch.save(model.state_dict(), RUNS / "best.pt")
        print(f"epoch {epoch:3}  loss {history[-1]['loss']:.4f}  val boundary IoU {iou:.4f}  "
              f"best {best:.4f}  {time.time() - started:.0f} s", flush=True)


if __name__ == "__main__":
    main()

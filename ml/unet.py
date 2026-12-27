"""A small U-Net that finds field boundaries, written by us and trained from scratch.

The encoder halves the picture three times to see more of the surroundings, the decoder
enlarges it again, and skip connections carry the sharp edges across. It gives two
scores for every pixel: inside a field, or on a field boundary.

It cannot say what is farmland, because the training data marks nothing as "not a field".
"""

import torch
from torch import nn

BANDS = 4
CLASSES = 2  # 0 inside a field, 1 boundary
WIDTHS = (32, 64, 128, 256)


def block(before: int, after: int) -> nn.Sequential:
    """Two rounds of 3 x 3 convolution, batch normalisation and ReLU."""
    layers = []
    for channels in (before, after):
        layers += [nn.Conv2d(channels, after, 3, padding=1, bias=False), nn.BatchNorm2d(after), nn.ReLU()]
    return nn.Sequential(*layers)


class UNet(nn.Module):
    def __init__(self, mean=(0.0,) * BANDS, std=(1.0,) * BANDS):
        super().__init__()
        # Kept with the weights, so whoever runs the model cannot forget this step.
        self.register_buffer("mean", torch.tensor(mean).view(1, -1, 1, 1))
        self.register_buffer("std", torch.tensor(std).view(1, -1, 1, 1))
        self.encoders = nn.ModuleList(block(a, b) for a, b in zip((BANDS, *WIDTHS), WIDTHS))
        self.shrink = nn.MaxPool2d(2)
        pairs = list(zip(WIDTHS[::-1], WIDTHS[::-1][1:]))
        self.enlarge = nn.ModuleList(nn.ConvTranspose2d(a, b, 2, stride=2) for a, b in pairs)
        self.decoders = nn.ModuleList(block(2 * b, b) for _, b in pairs)
        self.scores = nn.Conv2d(WIDTHS[0], CLASSES, 1)

    def forward(self, image):
        x = (image - self.mean) / self.std
        skips = []
        for encoder in self.encoders[:-1]:
            x = encoder(x)
            skips.append(x)
            x = self.shrink(x)
        x = self.encoders[-1](x)
        for enlarge, decoder, skip in zip(self.enlarge, self.decoders, reversed(skips)):
            x = decoder(torch.cat([skip, enlarge(x)], dim=1))
        return self.scores(x)

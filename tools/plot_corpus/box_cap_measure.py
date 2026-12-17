"""Measure the whisker cap and the box width of an exported box picture (ledger F-1485).

For every dark horizontal run of at least 12 px, grouped by the box it centres on, the topmost run
is the upper cap and the longest the box edge. Used on the ``box_cap2`` specimens' ``specimen.png``
(one box colour: black lines)::

    uv run --with pillow --with numpy python tools/plot_corpus/box_cap_measure.py <family dir>
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

MIN_RUN = 12
DARK = 100


def _runs(gray: np.ndarray) -> list[tuple[int, int, int]]:
    h, w = gray.shape
    out: list[tuple[int, int, int]] = []
    for y in range(h):
        row = gray[y] < DARK
        if not row.any():
            continue
        d = np.diff(np.concatenate(([0], row.astype(np.int8), [0])))
        for a, b in zip(np.where(d == 1)[0], np.where(d == -1)[0], strict=True):
            if MIN_RUN <= b - a < 0.4 * w:  # longer runs are the frame
                out.append((y, int(a), int(b)))
    return out


def measure(png: Path) -> list[tuple[int, int]]:
    """``(cap, box)`` px of every box of the picture whose box edge is over 100 px."""
    groups: list[list[tuple[int, int, int]]] = []
    centres: list[float] = []
    for y, a, b in _runs(np.asarray(Image.open(png).convert("L")).astype(int)):
        c = (a + b) / 2
        for i, k in enumerate(centres):
            if abs(k - c) < 20 or a <= k <= b:
                groups[i].append((y, a, b))
                break
        else:
            centres.append(c)
            groups.append([(y, a, b)])
    boxes = []
    for g in groups:
        g.sort()
        top = g[0]
        box = max(b - a for _, a, b in g)
        if box > 100:
            boxes.append((top[2] - top[1], box))
    return boxes


def main(argv: list[str]) -> int:
    for sub in sorted(Path(argv[0]).iterdir()):
        png = sub / "specimen.png"
        if png.exists():
            print(sub.name, [(cap, box, round(100 * cap / box, 1)) for cap, box in measure(png)])
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

"""Judge the import's PER-BOX fills against Origin's own pictures (ledger F-955).

``box_look.boxes`` gives each box of a page its own fill. Origin's picture of the page
(``page_png_oracle.py``: ``<out>/page_png/<file stem>__<page>.png``, exported from a COPY in an
owned ``Origin.Application``) is the oracle: a box is drawn flat in its fill (blended with white
by its transparency), so its colour is a block of pixels. For every corpus layer whose import
carries ``box_look.boxes`` the colours of the boxes, in order, must be the colours of the blocks
found left to right in the picture (a legend swatch adds a block; a thin box may lose one: one
sequence must hold the other in order), and every box colour must be found. Prints one line
per layer and the totals; nothing derived from the corpus is committed::

    uv run python tools/plot_corpus/box_colour_judge.py --pngs <out>/page_png [--corpus DIR]
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from curve_style_compare import decode_file  # noqa: E402

MIN_WIDTH, MIN_HEIGHT, MERGE = 12, 25, 12  # px of a block; the gap that splits two blocks


def _rgb(hex_colour: str) -> tuple[int, ...]:
    return tuple(int(hex_colour[i : i + 2], 16) for i in (1, 3, 5))


def seen_colour(fill: str, alpha: float) -> tuple[int, ...]:
    """The colour a flat box of ``fill`` and ``alpha`` shows over a white page."""
    return tuple(round(255 - (255 - c) * alpha) for c in _rgb(fill))


def blocks(image: np.ndarray, colour: tuple[int, ...]) -> list[float]:
    """Centres (x) of the blocks of ``colour``: runs of columns with enough pixels of it."""
    hit = np.abs(image - np.array(colour)).max(axis=2) <= 2
    cols = np.flatnonzero(hit.sum(axis=0) >= MIN_HEIGHT)
    out: list[float] = []
    if not len(cols):
        return out
    start = prev = int(cols[0])
    for x in [*map(int, cols[1:]), 10**9]:
        if x - prev > MERGE:
            if prev - start >= MIN_WIDTH:
                out.append((start + prev) / 2)
            start = x
        prev = x
    return out


def _subsequence(want: list[Any], got: list[Any]) -> bool:
    it = iter(got)
    return all(any(w == g for g in it) for w in want)


def judge(fig: dict[str, Any], png: Path) -> tuple[bool, str]:
    """``(ok, why)`` for one figure against Origin's picture of its page."""
    image = np.array(Image.open(png).convert("RGB")).astype(int)
    look = fig["box_look"]
    base = {k: look[k] for k in ("fill", "alpha")}
    want: list[tuple[int, ...]] = []
    for own in look["boxes"]:
        box = {**base, **{k: v for k, v in own.items() if k in base}}
        want.append(seen_colour(box["fill"], float(box["alpha"])))
    found = sorted((x, c) for c in set(want) for x in blocks(image, c))
    got = [c for _, c in found]
    squash = lambda seq: [c for i, c in enumerate(seq) if i == 0 or c != seq[i - 1]]  # noqa: E731
    if not set(want) <= set(got):
        return False, f"colours missing: {sorted(set(want) - set(got))}"
    w, g = squash(want), squash(got)
    # the picture holds the boxes in order, plus a legend swatch or minus a box too thin
    if not (_subsequence(w, g) or _subsequence(g, w)):
        return False, "order differs"
    return True, f"{len(want)} boxes, {len(set(want))} colours, {len(got)} blocks"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--pngs", type=Path, required=True)
    ap.add_argument("--corpus", type=Path, default=None)
    args = ap.parse_args(argv)
    root = args.corpus or find_corpus()
    ok = bad = 0
    for src in sorted(root.rglob("*.opju")):
        pngs = list(args.pngs.glob(f"{src.stem}__*.png"))
        if not pngs:
            continue
        figs = decode_file(src)
        for png in pngs:
            page = png.stem.split("__", 1)[1]
            for (name, _layer), group in figs.items():
                for fig in group:
                    if name != page or not (fig.get("box_look") or {}).get("boxes"):
                        continue
                    good, why = judge(fig, png)
                    ok, bad = ok + good, bad + (not good)
                    print("ok  " if good else "FAIL", src.stem, page, why)
    print(f"{ok} equal, {bad} different")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())

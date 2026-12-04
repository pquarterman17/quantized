"""Judge the decoded column fills against Origin's own saved picture of each page.

Wave 50 (``bar-looks`` lane, ledger F-651). The read-back (``bar_look_judge.py``) judges the fill
Origin REPORTS; this judges what Origin DREW. A page's saved preview (the PNG the project carries,
``saved_preview``) is searched for each decoded solid fill colour: a bar is a large flat area, so
the exact colour must stand in the picture with at least ``--min-pixels`` pixels (a preview is
about 200 px wide: a bar is 30 to 400 of them). A fill that is not there is ``different``; a fill
the picture cannot judge (white, which is the page itself; a patterned bar; a colour per point) is
``not judged``.

    uv run python tools/plot_corpus/bar_look_picture.py [--corpus <dir>] [--only <text>]

Output is a table and counts; nothing derived from the corpus is committed.
"""

from __future__ import annotations

import argparse
import base64
import io
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from axis_title_oracle import find_corpus  # noqa: E402
from score_import import import_specimen  # noqa: E402


def preview_pixels(fig: dict[str, Any]) -> Any:
    """The page's saved preview as an (n, 3) array of RGB pixels, or ``None`` without one."""
    import numpy as np
    from PIL import Image

    prev = fig.get("saved_preview")
    if not prev or not prev.get("data"):
        return None
    im = Image.open(io.BytesIO(base64.b64decode(prev["data"]))).convert("RGB")
    return np.asarray(im, dtype=float).reshape(-1, 3)


def fill_pixels(pixels: Any, fill: str) -> int:
    """Pixels of the preview that are ``fill`` itself or ``fill`` laid over white at 35 to 100 %:
    Origin draws a bar with transparency on many pages (a thin bar is a blend), and the hue of the
    blend is the fill's. Within 10 levels per channel."""
    import numpy as np

    f = np.array([int(fill[i : i + 2], 16) for i in (1, 3, 5)], dtype=float)
    hit = np.zeros(len(pixels), dtype=bool)
    for a in np.linspace(0.35, 1.0, 14):
        hit |= (np.abs(pixels - (a * f + (1 - a) * 255.0)) <= 10.0).all(axis=1)
    return int(hit.sum())


def judge_figure(fig: dict[str, Any], min_pixels: int) -> list[tuple[str, str, int]]:
    """``(y column, decoded fill, pixels in the picture)`` per solid bar fill of ``fig``."""
    colours: Any = None
    out: list[tuple[str, str, int]] = []
    for c in fig.get("curves", []):
        fill = c.get("color")
        if c.get("plotType") not in ("column", "bar", "stacked_column") or not fill:
            continue
        if fill == "#FFFFFF" or c.get("barPattern") or c.get("barByPoint"):
            out.append((c["y"], fill, -1))  # not judged: the page is white; a pattern is not flat
            continue
        if colours is None:
            colours = preview_pixels(fig)
        if colours is None:
            break
        out.append((c["y"], fill, fill_pixels(colours, fill)))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--corpus", type=Path, default=None)
    ap.add_argument("--only", default="", help="comma list: a path must hold one of them")
    ap.add_argument("--min-pixels", type=int, default=12)
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    root = args.corpus or find_corpus()
    counts: Counter[str] = Counter()
    for path in sorted(root.rglob("*.opju")):
        rel = path.relative_to(root).as_posix()
        if (
            not any(o in rel for o in args.only.split(","))
            or "_exports" in rel
            or "generated" in rel
        ):
            continue
        try:
            _books, figs, _ = import_specimen(path)
        except Exception as exc:  # noqa: BLE001
            print("import failed", rel[-60:], repr(exc)[:80])
            continue
        for fig in figs:
            for y, fill, px in judge_figure(fig, args.min_pixels):
                verdict = (
                    "not judged" if px < 0 else "equal" if px >= args.min_pixels else "different"
                )
                counts[verdict] += 1
                if verdict == "different":
                    print("different", rel[-50:], fig.get("name"), y, fill, px)
    print(dict(counts))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

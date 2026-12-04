"""Pure image and curve-fit helpers of the wave 52 specimens (``names_w52.py``): no Origin.

Contact sheets (PIL), frame detection, symbol / dash / drop-line measurement on an exported
PNG, and the
scale-type candidate fit. Split out of ``names_w52`` for the tools size ceiling.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any


def frame_center(im: Any) -> tuple[int, int]:
    """Centre of the axes frame of an exported specimen (long dark rows and columns)."""
    import numpy as np

    a = np.asarray(im.convert("L")) < 100
    rows = np.where(a.sum(axis=1) > 0.4 * a.shape[1])[0]
    cols = np.where(a.sum(axis=0) > 0.4 * a.shape[0])[0]
    if not len(rows) or not len(cols):
        return a.shape[1] // 2, a.shape[0] // 2
    return int((cols.min() + cols.max()) // 2), int((rows.min() + rows.max()) // 2)


def sheet(
    items: list[tuple[str, Path]], dest: Path, cols: int = 10, half: int = 45, zoom: int = 2
) -> None:
    """A labelled contact sheet: the area around each frame centre, label above."""
    from PIL import Image, ImageDraw

    cell = 2 * half * zoom
    rows = (len(items) + cols - 1) // cols
    img = Image.new("RGB", (cols * cell, rows * (cell + 16)), "white")
    dr = ImageDraw.Draw(img)
    for i, (label, png) in enumerate(items):
        if not png.exists():
            continue
        im = Image.open(png).convert("RGB")
        cx, cy = frame_center(im)
        crop = im.crop((cx - half, cy - half, cx + half, cy + half)).resize((cell, cell))
        x, y = (i % cols) * cell, (i // cols) * (cell + 16)
        img.paste(crop, (x, y + 16))
        dr.text((x + 4, y + 2), label, fill="black")
        dr.rectangle((x, y + 16, x + cell - 1, y + 16 + cell - 1), outline="#cccccc")
    img.save(dest)


def sheet_full(items: list[tuple[str, Path]], dest: Path, cols: int = 3, width: int = 600) -> None:
    """A labelled contact sheet of whole exported graphs (tick labels stay readable)."""
    from PIL import Image, ImageDraw

    ims = [(lab, Image.open(p).convert("RGB")) for lab, p in items if p.exists()]
    if not ims:
        return
    h = int(ims[0][1].height * width / ims[0][1].width)
    rows = (len(ims) + cols - 1) // cols
    img = Image.new("RGB", (cols * width, rows * (h + 16)), "white")
    dr = ImageDraw.Draw(img)
    for i, (lab, im) in enumerate(ims):
        x, y = (i % cols) * width, (i // cols) * (h + 16)
        img.paste(im.resize((width, h)), (x, y + 16))
        dr.text((x + 4, y + 2), lab, fill="black")
    img.save(dest)


def center_row(png: Path) -> tuple[Any, int, int]:
    """(luminance array, frame centre x, y) of an export."""
    import numpy as np
    from PIL import Image

    im = Image.open(png).convert("L")
    cx, cy = frame_center(im)
    return np.asarray(im), cx, cy


def measure_symbol(png: Path, pt_per_px: float) -> dict[str, Any]:
    """Outer width, height and edge thickness (points) of the one symbol near the frame centre.
    The edge is the run of near-black pixels at the left end of the horizontal line through the
    symbol's own centre; the interior is grey, the page white."""
    import numpy as np

    a, cx, cy = center_row(png)
    box = a[cy - 120 : cy + 120, cx - 120 : cx + 120] < 250
    ys, xs = np.where(box)
    if not len(xs):
        return {"found": False}
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    row = a[cy - 120 + (y0 + y1) // 2, cx - 120 + x0 : cx - 120 + x1 + 1]
    edge = 0
    for v in row:
        if v < 70:
            edge += 1
        else:
            break
    return {
        "found": True,
        "width_pt": round((x1 - x0 + 1) * pt_per_px, 3),
        "height_pt": round((y1 - y0 + 1) * pt_per_px, 3),
        "edge_px": edge,
        "edge_pt": round(edge * pt_per_px, 3),
    }


def y_positions(png: Path, n: int) -> list[float | None]:
    """Fraction of the frame height (0 bottom, 1 top) of each of the ``n`` symbols, which sit at
    X = 1..n over an X range of 0 to n + 1 (found as the dark blob in each X column)."""
    import numpy as np
    from PIL import Image

    a = np.asarray(Image.open(png).convert("L")) < 100
    rows = np.where(a.sum(axis=1) > 0.4 * a.shape[1])[0]
    cols = np.where(a.sum(axis=0) > 0.4 * a.shape[0])[0]
    top, bot, left, right = rows.min(), rows.max(), cols.min(), cols.max()
    out: list[float | None] = []
    for i in range(1, n + 1):
        cx = left + (right - left) * i / (n + 1)
        band = a[top + 3 : bot - 2, int(cx) - 6 : int(cx) + 7]
        ys = np.where(band.sum(axis=1) >= 8)[0]  # rows where a wide dark run: the symbol
        out.append(None if not len(ys) else float(1 - (ys.mean() + 3) / (bot - top)))
    return out


def candidates(ys: list[float]) -> dict[str, list[float]]:
    """The transforms a scale type could be (values taken as PERCENT where Origin's are)."""
    from math import log
    from statistics import NormalDist

    nd = NormalDist()
    out = {
        "linear": list(ys),
        "log10/ln/log2": [log(y) for y in ys],
        "probability/probit": [nd.inv_cdf(y / 100) for y in ys],
        "logit": [log((y / 100) / (1 - y / 100)) for y in ys],
        "reciprocal": [1 / y for y in ys],
        "discrete (rank)": [float(i) for i in range(len(ys))],
    }
    out["weibull ln(-ln(1-p))"] = [log(-log(1 - y / 100)) for y in ys]
    for k in range(-1, 6):
        for m in (1.0, 3.0):
            c = m * 10.0**k
            out[f"offset reciprocal 1/(y+{c:g})"] = [1 / (y + c) for y in ys]
    return out


def best_fit(ys: list[float], pos: list[float | None], lo: float, hi: float) -> dict[str, float]:
    """Max |position error| (fraction of the frame) of each candidate against the measured one."""
    errs: dict[str, float] = {}
    for name, f in candidates(ys).items():
        edge = (
            candidates([lo, hi])[name] if not name.startswith("discrete") else [-0.5, len(ys) - 0.5]
        )
        lo_t, hi_t = edge
        if lo_t == hi_t:
            continue
        e = [abs((f[i] - lo_t) / (hi_t - lo_t) - p) for i, p in enumerate(pos) if p is not None]
        errs[name] = round(max(e), 3) if e else 9.0
    best: dict[str, float] = {}
    for k, v in sorted(errs.items(), key=lambda kv: kv[1]):
        fam = "offset reciprocal" if k.startswith("offset reciprocal") else k
        if fam not in best:
            best[k if fam == k else f"{k} (best c)"] = v
    return best


def runs_on_line(png: Path, pt_per_px: float) -> dict[str, Any]:
    """On and off runs (points) along the horizontal line through the frame centre, inside a
    window around the centre (away from the axes). The first and last run of the window are cut
    by it and dropped; ``unit`` is the first on, off, on, off ... of the pattern."""
    import numpy as np

    a, cx, cy = center_row(png)
    band = a[cy - 2 : cy + 3].min(axis=0) < 128  # the line is wide, so any of 5 rows is on it
    half = min(1500, cx - 200)
    win = band[cx - half : cx + half]
    xs = np.where(np.diff(win.astype(int)) != 0)[0] + 1
    edges = [0, *xs.tolist(), len(win)]
    seg = [(bool(win[edges[i]]), edges[i + 1] - edges[i]) for i in range(len(edges) - 1)]
    mid = seg[1:-1]
    unit = [(("on" if on else "off"), round(n * pt_per_px, 2)) for on, n in mid[:8]]
    return {"n_runs": len(mid), "unit": unit}


def drop_measure(png: Path, ppp: float) -> dict[str, Any]:
    """Thickness and dash pattern (points) of the VERTICAL drop line under the point at the frame
    centre: thickness across a row a quarter of the frame below, runs down the column."""
    import numpy as np

    a, cx, cy = center_row(png)
    rows = np.where((a < 100).sum(axis=1) > 0.4 * a.shape[1])[0]
    bottom = int(rows.max())
    r = cy + (bottom - cy) // 2
    row = a[r, cx - 150 : cx + 151] < 128
    c = 150
    if not row[c]:
        near = np.where(row)[0]
        if not len(near):
            return {"drawn": False}
        c = int(near[np.argmin(np.abs(near - c))])
    lo = hi = c
    while lo > 0 and row[lo - 1]:
        lo -= 1
    while hi < len(row) - 1 and row[hi + 1]:
        hi += 1
    col = a[cy + 150 : bottom - 6, cx - 150 + (lo + hi) // 2] < 128
    xs = np.where(np.diff(col.astype(int)) != 0)[0] + 1
    edges = [0, *xs.tolist(), len(col)]
    seg = [
        (("on" if col[edges[i]] else "off"), round((edges[i + 1] - edges[i]) * ppp, 2))
        for i in range(len(edges) - 1)
    ]
    return {"drawn": True, "thickness_pt": round((hi - lo + 1) * ppp, 3), "runs": seg[1:-1][:8]}

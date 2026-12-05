# ruff: noqa: E501
"""Detector: text of an exported figure that overlaps other text, a frame or the page edge.

Dev tool, not shipped. It takes a laid-out matplotlib ``Figure`` and returns the box of every
drawn text (in points, origin bottom-left of the page), then lists

* ``text x text``      two texts whose boxes share more than ``EPS`` points both ways
* ``text x frame``     a text straddling an axes frame (its own or a neighbour's), or standing
                       inside an axes that is not its own
* ``text x legend``    a text that is not the legend's own, under a legend box
* ``text x page``      a text cut by the page edge (only when the page is not saved tight)

each with the overlap in pt (the smaller of the two depths) and a CAUSE key ``a|b`` made of the
two text KINDS (``tick-x``, ``tick-y``, ``tick-r``, ``xlabel``, ``ylabel``, ``title``, ``legend``,
``note``, ``panel``, ``offset``, ``other``), so the count per cause is the table the fixes work
from.

``capture()`` is a context manager that records every figure saved while it is open (it wraps
``Figure.savefig``), so any export route can be measured in-process through ``TestClient``.
"""

from __future__ import annotations

import contextlib
import re
import threading
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.legend import Legend
from matplotlib.text import Annotation, Text

EPS = 1.0  # points: an overlap thinner than this (glyph-box slack) is not reported
PANEL_RE = re.compile(r"^\(?[A-Za-z]\)$|^\([A-Za-z]\)$")


@dataclass
class Box:
    kind: str
    text: str
    x0: float
    y0: float
    x1: float
    y1: float
    owner: int | None = None  # id() of the axes it belongs to
    legend: int | None = None  # id() of its legend
    turned: bool = False  # rotated off a right angle: its box is not its ink (a contour label)

    @property
    def w(self) -> float:
        return self.x1 - self.x0

    @property
    def h(self) -> float:
        return self.y1 - self.y0


@dataclass
class Hit:
    cause: str
    pt: float
    a: str
    b: str
    where: str = ""


@dataclass
class Report:
    boxes: list[Box] = field(default_factory=list)
    hits: list[Hit] = field(default_factory=list)

    def causes(self) -> dict[str, int]:
        out: dict[str, int] = {}
        for h in self.hits:
            out[h.cause] = out.get(h.cause, 0) + 1
        return out


_LOCK = threading.Lock()


def _kind_of_text(t: Text) -> str:
    s = t.get_text().strip()
    if isinstance(t, Annotation):
        return "note"
    if PANEL_RE.match(s):
        return "panel"
    return "note"


def _ticks(ax: Axes) -> Iterator[tuple[str, Text]]:
    if ax.name == "3d":  # Axis3D lays its labels out in projected space: not measurable here
        return
    for name, axis in (("x", ax.xaxis), ("y", ax.yaxis)):
        if not axis.get_visible():
            continue
        try:
            ticks = axis._update_ticks()  # type: ignore[attr-defined]
        except Exception:
            continue
        kind = "tick-r" if ax.name == "polar" else f"tick-{name}"
        for tk in ticks:
            for lab in (tk.label1, tk.label2):
                if lab.get_visible() and lab.get_text().strip():
                    yield kind, lab


def collect(fig: Figure) -> tuple[list[Box], list[tuple[Axes, tuple[float, float, float, float]]]]:
    """Text boxes of every drawn text and the frame of every visible axes (points)."""
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    k = 72.0 / fig.dpi
    boxes: list[Box] = []
    seen: set[int] = set()

    def add(kind: str, t: Text, owner: Any = None, legend: Any = None) -> None:
        if id(t) in seen or not t.get_visible() or not t.get_text().strip():
            return
        seen.add(id(t))
        try:
            bb = t.get_window_extent(rend)
        except Exception:
            return
        if bb.width <= 0 or bb.height <= 0:
            return
        boxes.append(
            Box(
                kind,
                t.get_text().strip().replace("\n", " ")[:40],
                bb.x0 * k,
                bb.y0 * k,
                bb.x1 * k,
                bb.y1 * k,
                id(owner) if owner is not None else None,
                id(legend) if legend is not None else None,
                round(t.get_rotation()) % 90 != 0,
            )
        )

    frames: list[tuple[Axes, tuple[float, float, float, float]]] = []
    for ax in fig.axes:
        if not ax.get_visible():
            continue
        for kind, lab in _ticks(ax):
            add(kind, lab, ax)
        for child in ax.child_axes:  # a top axis' numbers
            if child.get_visible() and child.axison and child.name == "rectilinear":
                for kind, lab in _ticks(child):
                    add(kind, lab, ax)
        add("xlabel", ax.xaxis.label, ax)
        add("ylabel", ax.yaxis.label, ax)
        for ttl in (ax.title, ax._left_title, ax._right_title):  # type: ignore[attr-defined]
            add("title", ttl, ax)
        add("offset", ax.xaxis.offsetText, ax)
        add("offset", ax.yaxis.offsetText, ax)
        for lg in [c for c in ax.get_children() if isinstance(c, Legend)]:
            for t in lg.get_texts():
                add("legend", t, ax, lg)
            ttl = lg.get_title()
            add("legend", ttl, ax, lg)
        if ax.axison and ax.patch.get_visible() or ax.axison:
            bb = ax.get_window_extent(rend)
            frames.append((ax, (bb.x0 * k, bb.y0 * k, bb.x1 * k, bb.y1 * k)))
    for lg in fig.legends:
        for t in lg.get_texts():
            add("legend", t, None, lg)
    extra: list[tuple[Any, Text]] = [(None, t) for t in fig.texts]
    for ax in fig.axes:
        if ax.get_visible() and ax.name != "3d":
            extra += [(ax, t) for t in ax.texts]
    for owner, t in extra:
        add(_kind_of_text(t), t, owner)
    return boxes, frames


def _ov(a: Box, b: Box) -> float:
    w = min(a.x1, b.x1) - max(a.x0, b.x0)
    h = min(a.y1, b.y1) - max(a.y0, b.y0)
    return min(w, h) if w > EPS and h > EPS else 0.0


def _nested(f: tuple[float, float, float, float], g: tuple[float, float, float, float]) -> bool:
    """One frame lies inside the other (twin axes, an inset, a colour bar's host)."""

    def inside(a: tuple[float, ...], b: tuple[float, ...]) -> bool:
        return a[0] >= b[0] - 1 and a[1] >= b[1] - 1 and a[2] <= b[2] + 1 and a[3] <= b[3] + 1

    return inside(f, g) or inside(g, f)


def _segments(fig: Figure) -> list[tuple[float, float, float, float]]:
    """Short drawn lines in points: brackets, whiskers, error bars (a data curve is not one)."""
    import numpy as np
    from matplotlib.collections import LineCollection

    k = 72.0 / fig.dpi
    out: list[tuple[float, float, float, float]] = []
    for ax in fig.axes:
        if not ax.get_visible() or ax.name == "3d":
            continue
        for ln in ax.lines:
            xy = ln.get_xydata()
            if (
                not ln.get_visible()
                or ln.get_linestyle() in ("None", "", " ")
                or not 2 <= len(xy) <= 6
            ):
                continue
            pts = ln.get_transform().transform(np.ma.filled(xy, np.nan)) * k
            for a, b in zip(pts, pts[1:], strict=False):
                if np.isfinite([*a, *b]).all():
                    out.append((a[0], a[1], b[0], b[1]))
        for col in ax.collections:
            if (
                isinstance(col, LineCollection)
                and col.get_visible()
                and len(col.get_segments()) <= 200
            ):
                tr = col.get_transform()
                for seg in col.get_segments():
                    if len(seg) == 2:
                        pts = tr.transform(np.asarray(seg)) * k
                        out.append((pts[0][0], pts[0][1], pts[1][0], pts[1][1]))
    return out


def _inside(seg: tuple[float, float, float, float], b: Box) -> float:
    """Length (pt) of ``seg`` inside ``b`` shrunk by half a point (Liang-Barsky)."""
    x0, y0, x1, y1 = seg
    xmin, xmax, ymin, ymax = b.x0 + 0.5, b.x1 - 0.5, b.y0 + 0.5, b.y1 - 0.5
    dx, dy = x1 - x0, y1 - y0
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 - xmin), (dx, xmax - x0), (-dy, y0 - ymin), (dy, ymax - y0)):
        if p == 0:
            if q < 0:
                return 0.0
        else:
            t = q / p
            if p < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
    return max(0.0, t1 - t0) * (dx * dx + dy * dy) ** 0.5


def _legend_on_curves(fig: Figure) -> list[Hit]:
    """A legend box that a data curve of ANY axes passes through (twins included), unless the
    legend has a face (opaque enough) that keeps its text readable."""
    import numpy as np
    from matplotlib.path import Path
    from matplotlib.transforms import Bbox

    face_alpha = 0.82  # the app's legend face (figure_legend_fit.FACE_ALPHA)

    def curve_hits(box: Any) -> int:
        n = 0
        bx = Bbox.from_extents(box.x0, box.y0, box.x1, box.y1)
        for ax in fig.axes:
            for ln in ax.lines:
                if not getattr(ln, "_qz_shown", ln.get_visible()):
                    continue
                xy = ln.get_xydata()
                if len(xy) <= 6 or ln.get_linestyle() in ("None", "", " "):
                    continue
                pts = np.asarray(ln.get_transform().transform(np.ma.filled(xy, np.nan)))
                ok = np.isfinite(pts).all(axis=1)
                if ok.sum() > 1 and Path(pts[ok]).intersects_bbox(bx, filled=False):
                    n += 1
        return n

    out: list[Hit] = []
    k = 72.0 / fig.dpi
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    legs = [lg for ax in fig.axes for lg in ax.get_children() if isinstance(lg, Legend)]
    for lg in legs:
        alpha = lg.get_frame().get_alpha()
        if lg.get_frame_on() and alpha is not None and alpha >= face_alpha - 1e-9:
            continue
        bb = lg.get_window_extent(rend)
        n = curve_hits(bb)
        if n >= 1:
            out.append(
                Hit("legend|curve [text]", min(bb.width, bb.height) * k, "legend", f"{n} curves")
            )
    return out


def _tick_findings(fig: Figure) -> list[Hit]:
    """Two equal tick texts on one axis; names missing from a category axis (a tick that keeps its
    mark and name but whose name is hidden)."""
    out: list[Hit] = []
    for ax in fig.axes:
        if not ax.get_visible() or ax.name in ("3d", "polar"):
            continue
        for name, axis in (("x", ax.xaxis), ("y", ax.yaxis)):
            try:
                ticks = axis._update_ticks()  # type: ignore[attr-defined]
            except Exception:
                continue
            shown = [
                t.get_text().strip()
                for tk in ticks
                for t in (tk.label1, tk.label2)
                if t.get_visible() and t.get_text().strip()
            ]
            dup = {s for s in shown if shown.count(s) > 1}
            for s in sorted(dup):
                out.append(
                    Hit(f"tick-{name}|same [text]", 1.0, f"tick-{name}:{s}", "same text twice")
                )
            hidden = [
                tk.label1.get_text().strip()
                for tk in ticks
                if not tk.label1.get_visible() and tk.label1.get_text().strip()
            ]
            if (
                hidden
                and len(ax.get_xticks() if name == "x" else ax.get_yticks())
                and not any(c.isdigit() for h in hidden for c in h)
            ):
                out.append(
                    Hit(
                        f"tick-{name}|missing [names]",
                        float(len(hidden)),
                        "names",
                        ", ".join(hidden)[:40],
                    )
                )
    return out


def _plot_shrunk(fig: Figure) -> list[Hit]:
    """A plot whose width or height is under 60 % of what the layout gave it before the fit."""
    sizes = fig.__dict__.get("_qz_plot_sizes")
    if not sizes or len(sizes) != len(fig.axes):
        return []
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    out: list[Hit] = []
    for ax, (w0, h0) in zip(fig.axes, sizes, strict=True):
        if (
            not ax.get_visible()
            or not ax.axison
            or ax.name in ("3d", "polar")
            or w0 <= 0
            or h0 <= 0
        ):
            continue
        bb = ax.get_window_extent(rend)
        share = min(bb.width / w0, bb.height / h0)
        if share < 0.6 - 1e-3:
            out.append(
                Hit("plot|small [area]", (0.6 - share) * 100, "plot", f"{share:.0%} of its size")
            )
    return out


def _contour_label_overlaps(fig: Figure) -> list[Hit]:
    """Numbers on contour lines that stand within 1 em of each other."""
    out: list[Hit] = []
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    k = 72.0 / fig.dpi
    for ax in fig.axes:
        for cs in ax.collections:
            texts = [t for t in getattr(cs, "labelTexts", []) if t.get_visible()]
            boxes = []
            for t in texts:
                bb = t.get_window_extent(rend)
                pad = 0.5 * float(t.get_fontsize()) / k  # half an em in pixels
                boxes.append((bb.x0 - pad, bb.y0 - pad, bb.x1 + pad, bb.y1 + pad, t.get_text()))
            for i, a in enumerate(boxes):
                for b in boxes[i + 1 :]:
                    w = min(a[2], b[2]) - max(a[0], b[0])
                    h = min(a[3], b[3]) - max(a[1], b[1])
                    if w > 0 and h > 0:
                        out.append(Hit("contour|label [text]", min(w, h) * k, a[4], b[4]))
    return out


def _labels_3d(fig: Figure, tight: bool) -> list[Hit]:
    """A 3-D axes' titles that are cut by the page edge."""
    if tight:
        return []
    out: list[Hit] = []
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    k = 72.0 / fig.dpi
    for ax in fig.axes:
        if ax.name != "3d" or not ax.get_visible():
            continue
        for axis in (ax.xaxis, ax.yaxis, ax.zaxis):
            bb = axis.label.get_window_extent(rend)
            if not axis.label.get_text().strip():
                continue
            over = max(-bb.x0, -bb.y0, bb.x1 - fig.bbox.width, bb.y1 - fig.bbox.height) * k
            if over > EPS:
                out.append(
                    Hit("xlabel|page [text]", over, f"3d:{axis.label.get_text()}", "page edge")
                )
    return out


def analyse(fig: Figure, *, tight: bool = False) -> Report:
    """Every text-against-something overlap of ``fig`` as drawn."""
    with _LOCK:
        boxes, frames = collect(fig)
    rep = Report(boxes=boxes)
    k = 72.0 / fig.dpi
    pw, ph = fig.bbox.width * k, fig.bbox.height * k
    n = len(boxes)
    for i in range(n):
        a = boxes[i]
        for j in range(i + 1, n):
            b = boxes[j]
            if (a.legend is not None and a.legend == b.legend) or a.turned or b.turned:
                continue
            d = _ov(a, b)
            if d:
                kinds = sorted((a.kind, b.kind))
                rep.hits.append(
                    Hit("|".join(kinds) + " [text]", d, f"{a.kind}:{a.text}", f"{b.kind}:{b.text}")
                )
    for seg in _segments(fig):
        for a in boxes:
            if a.kind in ("note", "panel", "legend"):
                d = _inside(seg, a)
                if d > EPS:
                    rep.hits.append(
                        Hit(
                            f"{a.kind}|line [text]",
                            d,
                            f"{a.kind}:{a.text}",
                            "bracket / whisker / error bar",
                        )
                    )
    rep.hits.extend(_legend_on_curves(fig))
    rep.hits.extend(_tick_findings(fig))
    rep.hits.extend(_contour_label_overlaps(fig))
    rep.hits.extend(_labels_3d(fig, tight))
    own = {id(ax): fr for ax, fr in frames}
    for a in boxes:  # a typed or drawn note that rests on its own frame's top line
        if a.kind != "note" or a.turned:
            continue
        fr = own.get(a.owner) if a.owner is not None else None
        if (
            fr is not None
            and a.x0 >= fr[0] - 0.5
            and a.x1 <= fr[2] + 0.5
            and fr[3] - 1.5 < a.y1
            and a.y0 < fr[3]
        ):
            rep.hits.append(
                Hit(
                    "note|frame-edge [text]", a.y1 - fr[3] + 1.5, f"note:{a.text}", "top frame line"
                )
            )
    rep.hits.extend(_plot_shrunk(fig))
    own = {id(ax): fr for ax, fr in frames}
    for a in boxes:
        if a.turned:  # a rotated label's box is not its ink
            continue
        for ax, fr in frames:
            x0, y0, x1, y1 = fr
            if ax.name == "polar":
                if a.owner == id(ax) and a.kind != "tick-r":
                    pass
                cx, cy, rad = (x0 + x1) / 2, (y0 + y1) / 2, min(x1 - x0, y1 - y0) / 2
                if a.owner == id(ax) and a.kind in ("tick-r", "xlabel", "ylabel", "title"):
                    nx = min(max(cx, a.x0), a.x1)
                    ny = min(max(cy, a.y0), a.y1)
                    dmin = ((nx - cx) ** 2 + (ny - cy) ** 2) ** 0.5
                    dmax = max(
                        ((px - cx) ** 2 + (py - cy) ** 2) ** 0.5
                        for px in (a.x0, a.x1)
                        for py in (a.y0, a.y1)
                    )
                    if dmin < rad - EPS and dmax > rad + EPS:
                        rep.hits.append(
                            Hit(
                                f"{a.kind}|frame [text]",
                                min(rad - dmin, dmax - rad),
                                f"{a.kind}:{a.text}",
                                "circle",
                            )
                        )
                continue
            w = min(a.x1, x1) - max(a.x0, x0)
            h = min(a.y1, y1) - max(a.y0, y0)
            if w <= EPS or h <= EPS:
                continue
            mine = a.owner == id(ax)
            if mine:
                # its own frame: only a straddle (partly in, partly out) is a defect, and a
                # legend / note wholly inside is its place
                inside = (
                    a.x0 >= x0 - 0.5 and a.x1 <= x1 + 0.5 and a.y0 >= y0 - 0.5 and a.y1 <= y1 + 0.5
                )
                if inside:
                    continue
                depth = min(w, h)
                rep.hits.append(
                    Hit(f"{a.kind}|frame [text]", depth, f"{a.kind}:{a.text}", "own frame")
                )
            else:
                if a.owner is not None and id(ax) != a.owner:
                    mo = own.get(a.owner)
                    if mo is not None and _nested(mo, fr):
                        continue
                rep.hits.append(
                    Hit(
                        f"{a.kind}|frame-other [text]",
                        min(w, h),
                        f"{a.kind}:{a.text}",
                        "other axes",
                    )
                )
        if not tight:
            out = max(-a.x0, a.x1 - pw, -a.y0, a.y1 - ph)
            if out > EPS:
                rep.hits.append(
                    Hit(f"{a.kind}|page [text]", out, f"{a.kind}:{a.text}", "page edge")
                )
    return rep


@contextlib.contextmanager
def capture() -> Iterator[list[tuple[Figure, bool]]]:
    """Record every ``Figure`` saved while open as ``(figure, saved_tight)``."""
    out: list[tuple[Figure, bool]] = []
    orig = Figure.savefig

    def wrapped(self: Figure, fname: Any, *a: Any, **kw: Any) -> Any:
        res = orig(self, fname, *a, **kw)
        tight = kw.get("bbox_inches") == "tight"
        out.append((self, tight))
        return res

    Figure.savefig = wrapped  # type: ignore[method-assign]
    try:
        yield out
    finally:
        Figure.savefig = orig  # type: ignore[method-assign]


def disable_fixes() -> None:
    """Switch the export's own overlap fixes off (for a "before" table of the same code)."""
    import quantized.calc.figure_render as fr

    fr.fit_titles = lambda *a, **k: 0  # type: ignore[assignment]
    fr.fit_ticks = lambda *a, **k: 0  # type: ignore[assignment]
    for name in ("fit_legends", "thin_contour_labels", "fit_axes3d"):
        if hasattr(fr, name):
            setattr(fr, name, lambda *a, **k: 0)
    import quantized.calc.figure_polar as fp

    fp.ANGLE_PAD_PT = 6.0  # matplotlib's own pad

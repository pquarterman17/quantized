"""More findings of the text-overlap detector: curves under a legend, equal or missing tick
texts, a plot below 60 % of its size, contour numbers on each other, 3-D titles off the page."""

from __future__ import annotations

from typing import Any

from matplotlib.figure import Figure
from matplotlib.legend import Legend
from text_overlap_hit import EPS, Hit


def legend_on_curves(fig: Figure) -> list[Hit]:
    """A legend box that a data curve of ANY axes passes through (twins included), unless the
    legend has a face (opaque enough) that keeps its text readable."""
    import numpy as np
    from matplotlib.path import Path
    from matplotlib.transforms import Bbox

    from quantized.calc.figure_legend_fit import READING_FACE_ALPHA as face_alpha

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
        frame = lg.get_frame()
        # the face's effective opacity: the patch alpha when set, else the face colour's own alpha
        alpha = frame.get_alpha() if frame.get_alpha() is not None else frame.get_facecolor()[3]
        if lg.get_frame_on() and alpha >= face_alpha - 1e-9:
            continue
        bb = lg.get_window_extent(rend)
        n = curve_hits(bb)
        if n >= 1:
            out.append(
                Hit("legend|curve [text]", min(bb.width, bb.height) * k, "legend", f"{n} curves")
            )
    return out


def tick_findings(fig: Figure) -> list[Hit]:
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


def plot_shrunk(fig: Figure) -> list[Hit]:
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


def contour_label_overlaps(fig: Figure) -> list[Hit]:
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


def labels_3d(fig: Figure, tight: bool) -> list[Hit]:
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

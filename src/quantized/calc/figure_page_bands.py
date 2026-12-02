"""The scaling rule for a framed multi-panel page, export side (the screen's twin is
``frontend/src/lib/panelBandScale.ts``; ``tests/fixtures/wire/panel_band_scale.json`` pins the two
together).

A decoded Origin frame is the PLOT area; tick labels and axis titles sit outside it, in the gap to
the next
frame. On a small page (the default 6 x 4 in canvas) a gap is smaller than the bands that must fit
in it, and the
texts land on each other. The rule: shrink the tick fonts, the title fonts, the pads and the
markers together by
one scale ``s`` (never below ``BAND_FLOOR``, the smallest readable size); below the floor drop the
tick labels of
the offending axis first, then its title, so two texts are never drawn over each other. A page
whose gaps already
hold its bands is returned untouched, which also covers every single-panel figure.

Units are CSS px (96 per inch), the same numbers the screen decides with. ``k`` is how fast a BAND
shrinks with
its text: a matplotlib band is the text plus its pads, with no slack, so the export uses
``EXPORT_K`` = 1; uPlot's
default bands are generous and the screen uses 1.5.

Markers follow the PANEL's size as well (:func:`marker_scale`): a marker size on the wire is a
screen px count,
and a 7 pt marker on a 3 in frame is three times the screen's share of it.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

from quantized.calc.figure_page_layout import rect_inside

BAND_FLOOR = 0.65
BAND_STEP = 0.05
MIN_BAND_PX = 6.0
GLYPH_EM = 0.58
SCREEN_K = 1.5
EXPORT_K = 1.0
MARKER_FLOOR = 0.5
MARKER_REF_PX = 288.0  # 3 in
_PX_PER_IN = 96.0

Rect = tuple[float, float, float, float]  # left, top, width, height


@dataclass(frozen=True)
class Frame:
    """One panel at scale 1: its plot-area rect, the measured bands (l, t, r, b), and how they
    split."""

    rect: Rect
    inset: bool
    out: tuple[float, float, float, float]
    x_tick: float
    y_tick: float
    y_title_len: float
    x_title_len: float = 0.0


@dataclass(frozen=True)
class BandPlan:
    scale: float
    x_level: tuple[int, ...]
    y_level: tuple[int, ...]


def quantise(s: float) -> float:
    return max(BAND_FLOOR, math.floor(s / BAND_STEP + 1e-9) * BAND_STEP)


def pair_plan(gap: float, tick: float, title: float, k: float = EXPORT_K) -> tuple[float, int]:
    """(scale, level) for ONE pair: ``gap`` px must hold a band of ``tick`` + ``title`` px."""
    total = tick + title
    if total <= 0 or gap >= total:
        return 1.0, 0
    fit = (max(gap, 0.0) / total) ** (1.0 / k)
    if fit >= BAND_FLOOR:
        return fit, 0
    return BAND_FLOOR, 1 if gap >= title * BAND_FLOOR**k else 2


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return min(a1, b1) - max(a0, b0)


def framed_band_plan(frames: Sequence[Frame], k: float = EXPORT_K) -> BandPlan | None:
    """The plan for a page, or ``None`` when every gap already holds the bands that must fit in
    it."""
    n = len(frames)
    x_level = [0] * n
    y_level = [0] * n
    scale = 1.0
    tiled = [i for i in range(n) if not frames[i].inset]
    for i in tiled:
        a = frames[i]
        al, at, aw, ah = a.rect
        ar, ab = al + aw, at + ah
        below = right = -1
        for j in tiled:
            if j == i:
                continue
            bl, bt, bw, bh = frames[j].rect
            if (
                bt >= ab - 1
                and _overlap(al, ar, bl, bl + bw) > 0.5 * min(aw, bw)
                and (below < 0 or bt < frames[below].rect[1])
            ):
                below = j
            if (
                bl >= ar - 1
                and _overlap(at, ab, bt, bt + bh) > 0.5 * min(ah, bh)
                and (right < 0 or bl < frames[right].rect[0])
            ):
                right = j
        if below >= 0 and a.out[3] > MIN_BAND_PX:
            gap = frames[below].rect[1] - ab
            s, lv = pair_plan(gap, a.out[3] * a.x_tick, a.out[3] * (1 - a.x_tick), k)
            scale = min(scale, s)
            x_level[i] = max(x_level[i], lv)
        if right >= 0 and frames[right].out[0] > MIN_BAND_PX:
            b = frames[right]
            gap = b.rect[0] - ar
            own = b.out[0]
            s, lv = pair_plan(gap, a.out[2] + own * b.y_tick, own * (1 - b.y_tick), k)
            scale = min(scale, s)
            y_level[right] = max(y_level[right], lv)
        if right >= 0 and a.x_title_len > 0 and frames[right].x_title_len > 0:
            b = frames[right]
            dist = b.rect[0] + b.rect[2] / 2 - (al + aw / 2)
            total = a.x_title_len + b.x_title_len
            if total > 2 * dist:
                need = 2 * dist / total
                scale = min(scale, need)
                if need < BAND_FLOOR:
                    x_level[i if a.x_title_len >= b.x_title_len else right] = 2
        if below >= 0 and a.y_title_len > 0 and frames[below].y_title_len > 0:
            b = frames[below]
            dist = b.rect[1] + b.rect[3] / 2 - (at + ah / 2)
            total = a.y_title_len + b.y_title_len
            if total > 2 * dist:
                need = 2 * dist / total
                scale = min(scale, need)
                if need < BAND_FLOOR:
                    y_level[i if a.y_title_len >= b.y_title_len else below] = 2
    if scale >= 1.0 and not any(x_level) and not any(y_level):
        return None
    return BandPlan(quantise(scale), tuple(x_level), tuple(y_level))


def marker_scale(width: float, height: float) -> float:
    """The marker scale a ``width`` x ``height`` px frame asks for (1 at 3 in, never under
    ``MARKER_FLOOR``)."""
    m = math.sqrt(max(width, 0.0) * max(height, 0.0)) / MARKER_REF_PX
    return min(1.0, max(MARKER_FLOOR, m))


# ---- matplotlib side
# -----------------------------------------------------------------------------------------


def remember_axes(fig: Any, axes: Sequence[Any], ordered: Sequence[Any]) -> None:
    """Record the page's own axes (a twin y axis is not one) for :func:`settle_page_figure`, with
    which of them
    sit outside the tiling: an inset (its rect lies inside an earlier one) and a facet cell."""
    if not ordered:  # a grid page: the band rule is for decoded frames only
        return
    insets = [
        p.facets is not None
        or rect_inside(p.page_rect, [q.page_rect for q in ordered[:i] if q.page_rect])
        for i, p in enumerate(ordered)
    ]
    fig.qz_page_axes = (list(axes), insets)


def scale_axes(
    ax: Any, s: float, x_level: int, y_level: int, frame_px: tuple[float, float], inset: bool
) -> None:
    """Shrink one panel's texts and markers: ``s`` for the page scale, the panel's own size for
    the markers."""
    m = marker_scale(*frame_px) * (s if s < 1.0 else 1.0)
    if m < 1.0:
        for line in ax.get_lines():
            if line.get_marker() not in (None, "None", "", " "):
                line.set_markersize(max(2.0, line.get_markersize() * m))
        for coll in ax.collections:
            sizes: Any = getattr(coll, "get_sizes", lambda: [])()
            if len(sizes):
                coll.set_sizes([float(v) * m * m for v in sizes])
    if s >= 1.0 and not x_level and not y_level:
        return
    for axis, level in ((ax.xaxis, x_level), (ax.yaxis, y_level)):
        which = "x" if axis is ax.xaxis else "y"
        ticks = axis.get_ticklabels()
        size = float(ticks[0].get_fontsize()) if ticks else 8.0
        ax.tick_params(
            axis=which,
            labelsize=size * s,
            length=axis.get_majorticklines()[0].get_markersize() * s
            if axis.get_majorticklines()
            else 3.0,
            pad=3.5 * s,
        )
        axis.label.set_fontsize(float(axis.label.get_fontsize()) * s)
        axis.labelpad = float(axis.labelpad) * s
        if level >= 1:
            ax.tick_params(axis=which, **{"labelbottom" if which == "x" else "labelleft": False})
        if level >= 2:
            axis.label.set_text("")


def _measure(
    fig: Any, w_in: float, h_in: float, rects: Sequence[Rect | None]
) -> list[Frame] | None:
    held = getattr(fig, "qz_page_axes", None)
    if held is None:
        return None
    axes, insets = held
    renderer = fig.canvas.get_renderer()
    to_px = _PX_PER_IN / fig.dpi
    frames: list[Frame] = []
    for ax, inset, rect in zip(axes, insets, rects, strict=True):
        if rect is None:
            return None
        bb = ax.get_window_extent(renderer)
        xb = ax.xaxis.get_tightbbox(renderer)
        yb = ax.yaxis.get_tightbbox(renderer)
        ob = max(0.0, (bb.y0 - xb.y0) * to_px) if xb is not None else 0.0
        ol = max(0.0, (bb.x0 - yb.x0) * to_px) if yb is not None else 0.0
        xl = ax.xaxis.label
        yl = ax.yaxis.label
        xt = (
            (xl.get_window_extent(renderer).height + ax.xaxis.labelpad * fig.dpi / 72.0) * to_px
            if xl.get_text()
            else 0.0
        )
        yt = (
            (yl.get_window_extent(renderer).width + ax.yaxis.labelpad * fig.dpi / 72.0) * to_px
            if yl.get_text()
            else 0.0
        )
        ylen = yl.get_window_extent(renderer).height * to_px if yl.get_text() else 0.0
        xlen = xl.get_window_extent(renderer).width * to_px if xl.get_text() else 0.0
        frames.append(
            Frame(
                rect=rect,
                inset=inset,
                out=(ol, 0.0, 0.0, ob),
                x_tick=1.0 - min(1.0, xt / ob) if ob > 0 else 1.0,
                y_tick=1.0 - min(1.0, yt / ol) if ol > 0 else 1.0,
                y_title_len=ylen,
                x_title_len=xlen,
            )
        )
    return frames


def scale_page_axes(
    ax: Any, plan: BandPlan | None, idx: int, page_rect: Rect | None, w_in: float, h_in: float
) -> None:
    """:func:`scale_axes` for panel ``idx`` of a free-placement page (``plan`` None = no band
    scale)."""
    assert page_rect is not None
    frame_px = (page_rect[2] * w_in * _PX_PER_IN, page_rect[3] * h_in * _PX_PER_IN)
    if plan is None:
        scale_axes(ax, 1.0, 0, 0, frame_px, False)
    else:
        scale_axes(ax, plan.scale, plan.x_level[idx], plan.y_level[idx], frame_px, False)


def settle_page_figure(
    fig: Any, rebuild: Callable[..., Any], ordered: Sequence[Any], w_in: float, h_in: float
) -> Any:
    """``fig`` itself when its gaps hold their bands (or it is not a free-placement page), else
    the figure
    ``rebuild(bands=plan)`` draws at the plan's scale. ``ordered`` are the page's panels in axes
    order."""
    px = _PX_PER_IN
    rects: list[Rect | None] = [
        None
        if p.page_rect is None
        else (
            p.page_rect[0] * w_in * px,
            p.page_rect[1] * h_in * px,
            p.page_rect[2] * w_in * px,
            p.page_rect[3] * h_in * px,
        )
        for p in ordered
    ]
    frames = _measure(fig, w_in, h_in, rects)
    plan = framed_band_plan(frames) if frames else None
    return rebuild(bands=plan) if plan else fig

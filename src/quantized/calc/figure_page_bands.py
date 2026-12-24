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
from functools import partial
from typing import Any

from quantized.calc.figure_page_layout import rect_inside
from quantized.calc.figure_page_shared_x import plan_leaving_shared_x, shares_x_below
from quantized.calc.figure_title_gap import min_labelpad_pt

BAND_FLOOR = 0.65
BAND_STEP = 0.05
MIN_BAND_PX = 6.0
GLYPH_EM = 0.58
MIN_TITLE_CHARS = 6
DROP_TICKS = 1
DROP_TITLE = 2
DROP_LINES = 4  # a wrapped title keeps ONE line (cut to its panel) before it is dropped
SCREEN_K = 1.75
EXPORT_K = 1.0
TITLE_LINE_EM = 1.25  # the room a wrapped title's next line takes, as a multiple of its size
MARKER_FLOOR = 0.5
MARKER_REF_PX = 288.0  # 3 in
_PX_PER_IN = 96.0

Rect = tuple[float, float, float, float]  # left, top, width, height
Out = tuple[float, float, float, float]  # l, t, r, b
RectsAt = Callable[[list[Out]], "list[Rect] | None"]


@dataclass(frozen=True)
class Frame:
    """One panel at scale 1: the measured bands (l, t, r, b), how they split into tick labels and
    title, and the
    titles' lengths (px along their axis) and font sizes (px)."""

    inset: bool
    out: Out
    x_tick: float
    y_tick: float
    x_title_len: float = 0.0
    y_title_len: float = 0.0
    x_title_px: float = 14.0
    y_title_px: float = 14.0
    x_lines: int = 1  # lines the titles take at scale 1 (1 = unwrapped)
    y_lines: int = 1


@dataclass(frozen=True)
class BandPlan:
    scale: float
    x_drop: tuple[int, ...]
    y_drop: tuple[int, ...]
    x_chars: tuple[int | None, ...]
    y_chars: tuple[int | None, ...]
    # each panel's frame (width, height) in px when the plan was made for a page whose cells are not
    # fixed rects (a mixed page, ``figure_page_mixed``); empty = read the panel's own page_rect
    frame_px: tuple[tuple[float, float], ...] = ()
    lost: tuple[int, ...] = ()  # panels that leave their X numbers to the panel below


def band_ratio(s: float, k: float = EXPORT_K) -> float:
    return float(s**k)


def extra_lines_px(lines: int, px: float) -> float:
    """What a title of ``lines`` lines at ``px`` takes beyond its first line."""
    return max(0, lines - 1) * px * TITLE_LINE_EM


def title_band(title: float, extra: float, s: float, r: float) -> float:
    """A title band at scale ``s``: its slack shrinks by the band ratio ``r``, the extra lines of a
    WRAPPED title are text and shrink by ``s`` itself (the screen's ``titleBand``)."""
    ex = min(max(extra, 0.0), title)
    return (title - ex) * r + ex * s


def scaled_outs(
    frames: Sequence[Frame], s: float, x_drop: Sequence[int], y_drop: Sequence[int], k: float
) -> list[Out]:
    """The bands as drawn at scale ``s`` with these drops (tick labels and title shrink by the
    band ratio, a
    dropped part takes no room, the top padding does not scale)."""
    r = band_ratio(s, k)

    def part(total: float, tick: float, drop: int, extra: float) -> float:
        if drop & DROP_TITLE:
            title = 0.0
        elif drop & DROP_LINES:
            title = max(0.0, total * (1 - tick) - extra) * r
        else:
            title = title_band(total * (1 - tick), extra, s, r)
        return (0.0 if drop & DROP_TICKS else total * tick * r) + title

    return [
        (
            part(f.out[0], f.y_tick, y_drop[i], extra_lines_px(f.y_lines, f.y_title_px)),
            f.out[1],
            f.out[2] * r,
            part(f.out[3], f.x_tick, x_drop[i], extra_lines_px(f.x_lines, f.x_title_px)),
        )
        for i, f in enumerate(frames)
    ]


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return min(a1, b1) - max(a0, b0)


@dataclass
class _Fit:
    bands: list[tuple[str, int]]
    titles: list[tuple[str, int]]
    rects: list[Rect]
    out: list[Out]


def _evaluate(
    frames: Sequence[Frame],
    rects_at: RectsAt,
    s: float,
    x_drop: list[int],
    y_drop: list[int],
    k: float,
) -> _Fit | None:
    out = scaled_outs(frames, s, x_drop, y_drop, k)
    rects = rects_at(out)
    if rects is None:
        return None
    tiled = [i for i in range(len(frames)) if not frames[i].inset]
    bands: list[tuple[str, int]] = []
    titles: list[tuple[str, int]] = []
    def length(i: int, axis: str) -> float:
        drop = (x_drop if axis == "x" else y_drop)[i]
        raw = frames[i].x_title_len if axis == "x" else frames[i].y_title_len
        return 0.0 if drop & DROP_TITLE else raw * s

    for i in tiled:
        al, at, aw, ah = rects[i]
        ar, ab = al + aw, at + ah
        below = right = -1
        for j in tiled:
            if j == i:
                continue
            bl, bt, bw, bh = rects[j]
            if bt >= ab - 1 and _overlap(al, ar, bl, bl + bw) > 0.5 * min(aw, bw):
                if below < 0 or bt < rects[below][1]:
                    below = j
            if bl >= ar - 1 and _overlap(at, ab, bt, bt + bh) > 0.5 * min(ah, bh):
                if right < 0 or bl < rects[right][0]:
                    right = j
        if below >= 0 and frames[i].out[3] > MIN_BAND_PX and rects[below][1] - ab + 0.5 < out[i][3]:
            bands.append(("x", i))
        if (
            right >= 0
            and frames[right].out[0] > MIN_BAND_PX
            and rects[right][0] - ar + 0.5 < out[right][0] + out[i][2]
        ):
            bands.append(("y", right))
        if right >= 0 and length(i, "x") > 0 and length(right, "x") > 0:
            dist = rects[right][0] + rects[right][2] / 2 - (al + aw / 2)
            if length(i, "x") + length(right, "x") > 2 * dist:
                titles.append(("x", i if length(i, "x") >= length(right, "x") else right))
        if below >= 0 and length(i, "y") > 0 and length(below, "y") > 0:
            dist = rects[below][1] + rects[below][3] / 2 - (at + ah / 2)
            if length(i, "y") + length(below, "y") > 2 * dist:
                titles.append(("y", i if length(i, "y") >= length(below, "y") else below))
    return _Fit(bands, titles, rects, out)


def framed_band_plan(
    frames: Sequence[Frame],
    rects_at: RectsAt,
    k: float = EXPORT_K,
    clip: bool = False,
) -> BandPlan | None:
    """The plan for a page, or ``None`` when every gap holds its bands and every title fits its
    space.

    The LARGEST scale step (down from 1, never under ``BAND_FLOOR``) at which every pair fits in
    the layout AT THAT scale; only if the floor still fails, tick labels are dropped first and
    then titles, from the floor's own layout. ``clip`` shortens a title that outgrows its own
    panel (the screen's canvas clips a title; matplotlib does not, so the export passes False).
    ``rects_at`` maps the scaled bands to the frame rects: the export's are fixed in inches (the
    page rect), so its layout does not grow with the bands."""
    n = len(frames)
    x_drop = [0] * n
    y_drop = [0] * n
    scale = 1.0
    fit = _evaluate(frames, rects_at, 1.0, x_drop, y_drop, k)
    if fit is None:
        return None
    while (fit.bands or fit.titles) and scale > BAND_FLOOR + 1e-9:
        scale = max(BAND_FLOOR, round(scale - BAND_STEP, 2))
        fit = _evaluate(frames, rects_at, scale, x_drop, y_drop, k)
        assert fit is not None
    for _ in range(8):
        if not (fit.bands or fit.titles):
            break
        nx, ny = list(x_drop), list(y_drop)
        for axis, i in fit.bands:
            d = nx if axis == "x" else ny
            lines = (frames[i].x_lines if axis == "x" else frames[i].y_lines) > 1
            # tick labels first, then a wrapped title's extra lines, then the title
            if not d[i] & DROP_TICKS:
                d[i] |= DROP_TICKS
            elif lines and not d[i] & DROP_LINES:
                d[i] |= DROP_LINES
            else:
                d[i] |= DROP_TITLE
        for axis, i in fit.titles:
            (nx if axis == "x" else ny)[i] |= DROP_TITLE
        if nx == x_drop and ny == y_drop:
            break
        x_drop, y_drop = nx, ny
        fit = _evaluate(frames, rects_at, scale, x_drop, y_drop, k)
        assert fit is not None
    x_chars: list[int | None] = [None] * n
    y_chars: list[int | None] = [None] * n
    for i, f in enumerate(frames):  # a title kept to ONE line is cut to its panel, clip or not
        if f.inset:
            continue
        _left, _top, width, height = fit.rects[i]
        for axis in ("x", "y"):
            drops = x_drop if axis == "x" else y_drop
            if not drops[i] & DROP_LINES or drops[i] & DROP_TITLE:
                continue
            px = f.x_title_px if axis == "x" else f.y_title_px
            chars = math.floor((width if axis == "x" else height) / (GLYPH_EM * px * scale))
            if chars < MIN_TITLE_CHARS:
                drops[i] |= DROP_TITLE
            else:
                (x_chars if axis == "x" else y_chars)[i] = chars
    if clip:
        for i, f in enumerate(frames):
            if f.inset:
                continue
            left, top, width, height = fit.rects[i]
            o = fit.out[i]
            for axis in ("x", "y"):
                total = f.x_title_len if axis == "x" else f.y_title_len
                px = f.x_title_px if axis == "x" else f.y_title_px
                drops = x_drop if axis == "x" else y_drop
                if total <= 0 or drops[i] & (DROP_TITLE | DROP_LINES):
                    continue
                avail = (width + o[0] + o[2] if axis == "x" else height + o[1] + o[3]) - 6
                if total * scale <= avail:
                    continue
                chars = math.floor(avail / (GLYPH_EM * px * scale))
                if chars < MIN_TITLE_CHARS:
                    drops[i] |= DROP_TITLE
                else:
                    (x_chars if axis == "x" else y_chars)[i] = chars
    changed = (
        scale < 1.0
        or any(x_drop)
        or any(y_drop)
        or any(c is not None for c in x_chars)
        or any(c is not None for c in y_chars)
    )
    if not changed:
        return None
    return BandPlan(scale, tuple(x_drop), tuple(y_drop), tuple(x_chars), tuple(y_chars))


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
        or (
            p.page_rect is not None
            and rect_inside(p.page_rect, [q.page_rect for q in ordered[:i] if q.page_rect])
        )
        for i, p in enumerate(ordered)
    ]
    fig.qz_page_axes = (list(axes), insets)


def ellipsize(text: str, chars: int) -> str:
    """``text`` cut to ``chars`` characters, the last an ellipsis (what the screen's
    ``clipAxisTitle`` writes)."""
    return text if len(text) <= chars else text[: max(0, chars - 1)] + "…"


def _twin_axes(ax: Any) -> list[Any]:
    """The axes drawn over ``ax`` in its very same box (a second, third ... Y axis)."""
    box = ax.get_position().bounds
    return [o for o in ax.figure.axes if o is not ax and o.get_position().bounds == box]


def _shrink_y_axis(ax: Any, s: float) -> None:
    """The tick numbers, tick marks and title of ``ax``'s Y axis at ``s`` times their size, as
    :func:`scale_axes` shrinks the first Y axis: both take the panel's text size."""
    axis = ax.yaxis
    ticks = axis.get_ticklabels()
    size = float(ticks[0].get_fontsize()) if ticks else 8.0
    lines = axis.get_majorticklines()
    ax.tick_params(
        axis="y",
        labelsize=size * s,
        length=lines[0].get_markersize() * s if lines else 3.0,
        pad=3.5 * s,
    )
    axis.label.set_fontsize(float(axis.label.get_fontsize()) * s)
    axis.offsetText.set_fontsize(size * s)  # the x10^4 multiplier is a tick number too
    axis.labelpad = max(float(axis.labelpad) * s, min_labelpad_pt(axis))


def scale_axes(
    ax: Any,
    s: float,
    x: tuple[int, int | None],
    y: tuple[int, int | None],
    frame_px: tuple[float, float],
    markers: bool = True,
) -> None:
    """Shrink one panel's texts and markers: ``s`` for the page scale, the panel's own size for the
    markers (``markers`` False leaves them: an Origin page keeps its marker sizes). ``x`` and ``y``
    are what each axis drops (``DROP_*`` bits) and the most characters its
    title may keep (None = all of it)."""
    m = marker_scale(*frame_px) * (s if s < 1.0 else 1.0)
    twins = _twin_axes(ax)  # a second Y axis' curves and numbers shrink with the panel
    if markers and m < 1.0:
        for target in (ax, *twins):
            for line in target.get_lines():
                if line.get_marker() not in (None, "None", "", " "):
                    line.set_markersize(max(2.0, line.get_markersize() * m))
            for coll in target.collections:
                sizes: Any = getattr(coll, "get_sizes", lambda: [])()
                if len(sizes):
                    coll.set_sizes([float(v) * m * m for v in sizes])
    if s < 1.0:
        for twin in twins:
            _shrink_y_axis(twin, s)
    if s >= 1.0 and not x[0] and not y[0] and x[1] is None and y[1] is None:
        return
    for axis, (drop, chars) in ((ax.xaxis, x), (ax.yaxis, y)):
        which = "x" if axis is ax.xaxis else "y"
        if s < 1.0:
            ticks = axis.get_ticklabels()
            size = float(ticks[0].get_fontsize()) if ticks else 8.0
            lines = axis.get_majorticklines()
            ax.tick_params(
                axis=which,
                labelsize=size * s,
                length=lines[0].get_markersize() * s if lines else 3.0,
                pad=3.5 * s,
            )
            axis.label.set_fontsize(float(axis.label.get_fontsize()) * s)
            axis.offsetText.set_fontsize(size * s)
            axis.labelpad = max(float(axis.labelpad) * s, min_labelpad_pt(axis))
        if drop & DROP_TICKS:
            ax.tick_params(axis=which, **{"labelbottom" if which == "x" else "labelleft": False})
        if drop & DROP_TITLE:
            axis.label.set_text("")
        elif drop & DROP_LINES:
            flat = " ".join(str(axis.label.get_text()).split("\n"))
            axis.label.set_text(flat if chars is None else ellipsize(flat, chars))
        elif chars is not None:
            axis.label.set_text(ellipsize(axis.label.get_text(), chars))


def measure_page(fig: Any, rects: Sequence[Rect | None]) -> tuple[list[Frame], list[Rect]] | None:
    """The page's panels at scale 1 as the rule sees them (bands measured with matplotlib's
    renderer)."""
    held = getattr(fig, "qz_page_axes", None)
    if held is None or any(r is None for r in rects):
        return None
    axes, insets = held
    renderer = fig.canvas.get_renderer()
    to_px = _PX_PER_IN / fig.dpi
    frames: list[Frame] = []
    for ax, inset in zip(axes, insets, strict=True):
        bb = ax.get_window_extent(renderer)
        xb = ax.xaxis.get_tightbbox(renderer)
        yb = ax.yaxis.get_tightbbox(renderer)
        ob = max(0.0, (bb.y0 - xb.y0) * to_px) if xb is not None else 0.0
        ol = max(0.0, (bb.x0 - yb.x0) * to_px) if yb is not None else 0.0
        tbs = [t.yaxis.get_tightbbox(renderer) for t in _twin_axes(ax) if t.yaxis.get_visible()]
        orr = max([(t.x1 - bb.x1) * to_px for t in tbs if t is not None], default=0.0)  # 2nd Y axis
        xl = ax.xaxis.label
        yl = ax.yaxis.label
        pad = fig.dpi / 72.0
        xe = xl.get_window_extent(renderer) if xl.get_text() else None
        ye = yl.get_window_extent(renderer) if yl.get_text() else None
        xt = (xe.height + ax.xaxis.labelpad * pad) * to_px if xe is not None else 0.0
        yt = (ye.width + ax.yaxis.labelpad * pad) * to_px if ye is not None else 0.0
        frames.append(
            Frame(
                inset=inset,
                out=(ol, 0.0, orr, ob),
                x_tick=1.0 - min(1.0, xt / ob) if ob > 0 else 1.0,
                y_tick=1.0 - min(1.0, yt / ol) if ol > 0 else 1.0,
                x_title_len=xe.width * to_px if xe is not None else 0.0,
                y_title_len=ye.height * to_px if ye is not None else 0.0,
                x_title_px=float(xl.get_fontsize()) * _PX_PER_IN / 72.0,
                y_title_px=float(yl.get_fontsize()) * _PX_PER_IN / 72.0,
                x_lines=str(xl.get_text()).count("\n") + 1,
                y_lines=str(yl.get_text()).count("\n") + 1,
            )
        )
    return frames, [r for r in rects if r is not None]


def scale_page_axes(
    ax: Any,
    plan: BandPlan | None,
    idx: int,
    page_rect: Rect | None,
    w_in: float,
    h_in: float,
    markers: bool = True,
) -> None:
    """:func:`scale_axes` for panel ``idx`` of a free-placement page (``plan`` None = no band
    scale)."""
    assert page_rect is not None
    frame_px = (page_rect[2] * w_in * _PX_PER_IN, page_rect[3] * h_in * _PX_PER_IN)
    if plan is None:
        scale_axes(ax, 1.0, (0, None), (0, None), frame_px, markers)
    else:
        dropped = DROP_TICKS | DROP_TITLE if idx in plan.lost else plan.x_drop[idx]
        x = (dropped, plan.x_chars[idx])
        y = (plan.y_drop[idx], plan.y_chars[idx])
        scale_axes(ax, plan.scale, x, y, frame_px, markers)


def settle_page_figure(
    fig: Any, rebuild: Callable[..., Any], ordered: Sequence[Any], w_in: float, h_in: float
) -> Any:
    """``fig`` itself when its gaps hold their bands (or it is not a free-placement page), else the
    figure ``rebuild(bands=plan)`` draws at the plan's scale. ``ordered`` are the page's panels in
    axes order. The frame rects are the page rects, fixed in inches: unlike the screen, the layout
    does not grow when the bands shrink, so the rule's layout is constant here."""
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
    measured = measure_page(fig, rects)
    if measured is None:
        return fig
    frames, fixed = measured
    axes, insets = fig.qz_page_axes
    zero, none = (0,) * len(frames), (None,) * len(frames)
    shared, same = shares_x_below(axes, fixed, insets), BandPlan(1.0, zero, zero, none, none)
    plan_for = partial(framed_band_plan, rects_at=lambda _: fixed)
    plan = plan_leaving_shared_x(plan_for, frames, shared, same)
    return rebuild(bands=plan) if plan else fig

"""What a framed (free-placement) page export still drew differently from the screen, after the
band scale of ``figure_page_bands``:

* :func:`hide_shared_x` -- a panel whose x axis is shared with the panel below it (the screen's
  ``suppressedXIndices``, ``lib/panelLayout.ts``) prints no x numbers and no x title; the frontend
  sends that decision as ``hide_x`` on the panel, from the same function the screen uses.
* :func:`thin_tick_labels` -- tick labels that would touch are thinned the way the screen's
  ``thinFixedSteps`` does it (``lib/thinFixedStep.ts``): the labels kept sit on every ``m``-th tick,
  ``m`` the smallest whole number at which no two touch. The TICKS stay where the decode put them;
  only the numbers go. A page whose labels already clear each other is not touched at all.
* :func:`scale_legend` -- the legend is built before the page scale is known, so its font and its
  marker handles are scaled afterwards: the font with the page scale (as the axis titles), the
  handles by the factor the curves' own markers got.

Every function is a no-op when there is nothing to fix, so a roomy page exports byte for byte as
before. ``tests/fixtures/wire/page_export_polish.json`` pins the decisions to the screen's.
"""

from __future__ import annotations

from typing import Any

from matplotlib import ticker as mticker

from quantized.calc import figure_page_bands as fpb
from quantized.calc.axis_typed_overlay import is_typed
from quantized.calc.figure_frame import draw_panel_frame
from quantized.calc.figure_origin_text import tick_of
from quantized.calc.figure_page_labels import draw_page_labels
from quantized.calc.figure_reduction import reduction

GAP_EM_X = 0.5  # the space (in font sizes) two x labels keep between them
GAP_EM_Y = 0.15  # y labels are stacked: their boxes already hold a line of leading
_ZERO_TOL = 1e-9
_PX_PER_IN = 96.0


def hide_shared_x(ax: Any) -> None:
    """Blank this axes' x tick numbers and x title (a shared x axis is drawn once, at the bottom of
    its run)."""
    ax.tick_params(axis="x", which="both", labelbottom=False)
    ax.set_xlabel("")


def kept_every(
    spans: list[tuple[float, float]], zero_at: int | None, gap: float
) -> tuple[int, int]:
    """``(m, phase)``: the label spans (start, end along the axis, in order) kept are those at
    index ``i`` with ``i % m == phase``; ``m`` is the smallest whole step at which no two kept
    labels come closer than ``gap``. The phase keeps the zero tick when there is one."""
    n = len(spans)
    for m in range(1, max(n, 1) + 1):
        phases = [zero_at % m] if zero_at is not None else []
        phases += [p for p in range(m) if p not in phases]
        for phase in phases:
            kept = [spans[i] for i in range(phase, n, m)]
            if all(b[0] - a[1] >= gap for a, b in zip(kept, kept[1:], strict=False)):
                return m, phase
    return max(n, 1), 0


class _ThinnedFormatter(mticker.Formatter):
    """``inner`` with the labels of ``hidden`` tick values blanked (the tick itself stays)."""

    def __init__(self, inner: mticker.Formatter, hidden: set[float]) -> None:
        self.inner = inner
        self.hidden = hidden

    @staticmethod
    def key(value: float) -> float:
        return float(f"{value:.9g}")

    def set_locs(self, locs: Any) -> None:
        self.inner.set_locs(locs)

    def __call__(self, x: float, pos: int | None = None) -> str:
        return "" if self.key(x) in self.hidden else str(self.inner(x, pos))

    def get_offset(self) -> str:
        return str(self.inner.get_offset())


def _label_spans(ax: Any, which: str, renderer: Any) -> list[tuple[float, float, float]]:
    """``(tick value, start, end)`` along the axis of every drawn major tick label, in order."""
    axis = ax.xaxis if which == "x" else ax.yaxis
    axis.get_tightbbox(renderer)  # brings the ticks up to date
    lo, hi = sorted(axis.get_view_interval())
    eps = (hi - lo) * 1e-9
    ticks = axis.get_major_ticks()
    locs = axis.get_majorticklocs()
    if len(ticks) != len(locs):
        return []
    out: list[tuple[float, float, float]] = []
    for loc, tick in zip(locs, ticks, strict=True):
        label = tick.label1
        if not (lo - eps <= loc <= hi + eps) or not label.get_visible() or not label.get_text():
            continue
        bb = label.get_window_extent(renderer)
        a, b = (bb.x0, bb.x1) if which == "x" else (bb.y0, bb.y1)
        out.append((float(loc), float(min(a, b)), float(max(a, b))))
    out.sort(key=lambda t: t[1])
    return out


def thin_tick_labels(ax: Any) -> None:
    """Blank the tick labels of ``ax`` that would touch the label before them (see the module
    doc). Needs ``ax``'s figure at its final size, so call it once the panel is drawn."""
    renderer = ax.figure.canvas.get_renderer()
    small = reduction(ax.figure) < 1.0  # else the ends of panels side by side run together
    for which in ("x", "y"):
        axis = ax.xaxis if which == "x" else ax.yaxis
        spans = _label_spans(ax, which, renderer)
        if len(spans) < 2:
            continue
        ticks = axis.get_major_ticks()
        size_px = float(ticks[0].label1.get_fontsize()) * ax.figure.dpi / 72.0 if ticks else 8.0
        gap = size_px * (GAP_EM_X if which == "x" else GAP_EM_Y)
        # Typed ticks come first: one goes only where it would lie on another typed one.
        typed = [i for i, s in enumerate(spans) if is_typed(axis, s[0])]
        # stacked numbers' boxes carry room the digits do not use (a fifth of an em)
        slack = 0.0 if which == "x" else 0.2 * size_px
        fixed: list[int] = []
        for i in typed:
            if not fixed or spans[i][1] >= spans[fixed[-1]][2] - slack:
                fixed.append(i)
        free = [
            i for i, s in enumerate(spans) if i not in typed
            and all(s[1] - spans[j][2] >= gap or spans[j][1] - s[2] >= gap for j in fixed)
        ]
        zeros = [k for k, i in enumerate(free) if abs(spans[i][0]) <= _ZERO_TOL]
        m, phase = kept_every([spans[i][1:] for i in free], zeros[0] if zeros else None, gap)
        keep = {*fixed, *free[phase::m]}
        if len(keep) == len(spans):
            continue
        if small and len(keep) < 2 and spans[-1][1] >= spans[0][2]:
            keep = {0, len(spans) - 1}  # one number gives no scale: both ends
            if fixed:  # or the typed one and the end that is further from it
                away = [abs(spans[i][1] - spans[fixed[0]][1]) for i in (0, len(spans) - 1)]
                keep = {fixed[0], 0 if away[0] > away[1] else len(spans) - 1}
        hidden = {_ThinnedFormatter.key(s[0]) for i, s in enumerate(spans) if i not in keep}
        axis.set_major_formatter(_ThinnedFormatter(axis.get_major_formatter(), hidden))


def scale_legend(ax: Any, font: float, marker: float) -> None:
    """Shrink ``ax``'s legend with the page: its font by ``font`` (the page scale, as the axis
    titles shrink; the box follows, matplotlib sizes the handle box in font sizes) and the markers
    its handles carry by ``marker`` (the factor the curves' own markers got). The handles are
    copies made when the legend was built, before either was known."""
    leg = ax.get_legend()
    if leg is None or (font >= 1.0 and marker >= 1.0):
        return
    if font < 1.0:
        for text in leg.get_texts():
            text.set_fontsize(float(text.get_fontsize()) * font)
        if leg.get_title().get_text():
            leg.get_title().set_fontsize(float(leg.get_title().get_fontsize()) * font)
    if marker < 1.0:
        for handle in getattr(leg, "legend_handles", ()):
            get_marker = getattr(handle, "get_marker", None)  # a bar's key is a patch, not a line
            if get_marker is not None and get_marker() not in (None, "None", "", " "):
                handle.set_markersize(max(2.0, float(handle.get_markersize()) * marker))


def polish_page_axes(
    ax: Any,
    panel: Any,
    plan: fpb.BandPlan | None,
    idx: int,
    w_in: float,
    h_in: float,
    origin_f: float | None = None,
    origin_base: float | None = None,
) -> None:
    """One free-placement panel after it is drawn: its shared x axis hidden, the band scale, the
    legend scaled with the page and the curves' markers, then the touching tick labels thinned
    (last, so they are judged at the size they are drawn). ``origin_f`` (the page scale of an
    Origin page) keeps the markers' size: a page drawn at Origin's sizes times the page scale
    shrinks its TEXT by the band scale only where two texts would overprint (``figure_page_scale``
    states why: Origin's face is narrower than ours)."""
    if getattr(panel, "hide_x", False):
        hide_shared_x(ax)
    origin = origin_f is not None  # Origin's sizes times the page scale: markers keep their size
    fpb.scale_page_axes(ax, plan, idx, panel.page_rect, w_in, h_in, markers=not origin)
    r = panel.page_rect
    px = _PX_PER_IN
    s = min(plan.scale, 1.0) if plan is not None else 1.0
    marker = 1.0 if origin else fpb.marker_scale(r[2] * w_in * px, r[3] * h_in * px) * s
    scale_legend(ax, s, marker)
    if not getattr(ax, "_qz_stat_panel", False):  # a stat axis has its own rule (figure_page_stat)
        thin_tick_labels(ax)
    draw_page_labels(ax.figure, ax, r, getattr(panel, "page_labels", None), origin_f, s,
                      origin_base, tick_of(getattr(panel, "origin_text", None)))
    if getattr(panel, "frame", None):
        draw_panel_frame(ax, panel.frame)

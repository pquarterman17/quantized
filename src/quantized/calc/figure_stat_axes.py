"""The page's axis settings on a statistics figure (``text_fonts["axes"]``; the canvas twin is
``lib/statAxisView.ts`` and ``components/Stage/statAxisPaint.ts``).

The Stage reads the window's ``PlotView`` axis fields through ONE function and stamps the result
on its draws; the export request carries that same object as ``stat_axes`` and
``calc.figure_text_fonts.style_figure`` (the one call every flat and faceted statistics render
makes, before its layout) hands it here::

    {"x": SIDE, "y": SIDE, "frame": False | None, "tickPx": 14 | None, "titlePx": 17 | None}
    SIDE = {"lim": [lo | None, hi | None] | None, "reversed": bool, "step": float | None,
            "minor": int, "fmt": {"mode", "digits", "prefix", "suffix"} | None,
            "title": str, "titleStyle": "italic bold ",
            "grid": {"major", "minor", "color", "dash"} | None}

``x`` is the horizontal axis and ``y`` the vertical one, as on the canvas. A part the request does
not set is left exactly as the plot drew it; the tick-label and title sizes are canvas px, drawn
here in points (x 0.75).
Pure layer: mutates the given figure's axes.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from matplotlib.ticker import FixedLocator, MultipleLocator

from quantized.calc.axis_extras import apply_axis_extras
from quantized.calc.axis_style import apply_axis_style
from quantized.calc.figure_ticks import axis_tick_formatter

__all__ = ["apply_stat_axes"]


def _main_axes(fig: Any) -> list[Any]:
    """The axes the screen's X and Y mean: every panel's own axes, but not a twin (a Pareto
    chart's right-hand percentage axis shares the plot's frame and draws no patch of its own)
    and not a marginal plot's histogram strips (the screen draws their bars only)."""
    strips = ("marginal-x-bars", "marginal-y-bars")
    return [
        ax for ax in fig.axes
        if ax.patch.get_visible() and not any(c.get_gid() in strips for c in ax.get_children())
    ]


def _num(v: Any) -> float | None:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return float(v) if ok else None


def _title(axis: Any, side: Mapping[str, Any], pt: float | None, alone: bool) -> None:
    """The typed title, its style and the typed size, on whichever axes carries this axis' title
    (a lone axes takes the title even where the plot drew none: a half violin's group axis)."""
    text = side.get("title")
    label = axis.label
    if isinstance(text, str) and text and (label.get_text() or alone):
        label.set_text(text)
    style = str(side.get("titleStyle") or "")
    if "italic" in style:
        label.set_fontstyle("italic")
    if "bold" in style:
        label.set_fontweight("bold")
    if pt is not None and label.get_text():
        label.set_fontsize(pt)


def _ticks(ax: Any, axis: Any, which: str, side: Mapping[str, Any], px: float | None) -> None:
    fmt = side.get("fmt") if isinstance(side.get("fmt"), Mapping) else None
    extras: dict[str, Any] = {}
    if fmt:
        extras.update({k: fmt[k] for k in ("prefix", "suffix") if fmt.get(k)})
        formatter = axis_tick_formatter(fmt)
        if formatter is not None:
            axis.set_major_formatter(formatter)
    minor = side.get("minor")
    if isinstance(minor, int) and minor > 0:
        extras["minor"] = minor
    if px is not None:
        extras["size"] = px * 0.75
    step = _num(side.get("step"))
    ticks = side.get("ticks")
    if step is not None and step > 0:
        axis.set_major_locator(MultipleLocator(step))
    elif isinstance(ticks, (list, tuple)) and ticks:  # the screen's own major positions
        axis.set_major_locator(FixedLocator([float(t) for t in ticks]))
    if extras:
        apply_axis_extras(ax, extras if which == "x" else None, extras if which == "y" else None)
        # the canvas draws minor ticks on the left and bottom only
        ax.tick_params(which="minor", top=False, right=False)


def _range(ax: Any, which: str, side: Mapping[str, Any]) -> None:
    lim = side.get("lim")
    cur = ax.get_xlim() if which == "x" else ax.get_ylim()
    dom = side.get("domain")  # the span the canvas drew
    if isinstance(dom, (list, tuple)) and len(dom) == 2 and None not in dom and dom[0] < dom[1]:
        cur = (float(dom[0]), float(dom[1]))
        (ax.set_xlim if which == "x" else ax.set_ylim)(*cur)
    lo, hi = sorted(cur)
    if isinstance(lim, (list, tuple)) and len(lim) == 2:
        a, b = _num(lim[0]), _num(lim[1])
        lo, hi = (a if a is not None else lo), (b if b is not None else hi)
        if not hi > lo:  # a range that crosses itself is not drawn (the canvas keeps its own)
            lo, hi = sorted(cur)
        (ax.set_xlim if which == "x" else ax.set_ylim)(lo, hi)
    if side.get("reversed"):
        (ax.set_xlim if which == "x" else ax.set_ylim)(hi, lo)


def apply_stat_axes(fig: Any, spec: Any) -> None:
    """Apply ``spec`` (module doc) to every axes of ``fig``; ``None`` changes nothing."""
    if not isinstance(spec, Mapping):
        return
    title_pt = _num(spec.get("titlePx"))
    title_pt = title_pt * 0.75 if title_pt else None
    tick_px = _num(spec.get("tickPx"))
    axes = _main_axes(fig)
    for ax in axes:
        for which, axis, side_name in (("x", ax.xaxis, "bottom"), ("y", ax.yaxis, "left")):
            side = spec.get(which)
            if not isinstance(side, Mapping):
                continue
            _title(axis, side, title_pt, len(axes) == 1)
            _range(ax, which, side)
            _ticks(ax, axis, which, side, tick_px)
            grid = side.get("grid")
            if isinstance(grid, Mapping):
                fmt = {"grid": grid, "minor": side.get("minor")}
                apply_axis_style(ax, which, fmt, side=side_name)
        if spec.get("frame") is False:
            ax.spines["top"].set_visible(False)
            ax.spines["right"].set_visible(False)
            ax.tick_params(top=False, right=False)
    if tick_px is not None:  # one tick-label size for both axes
        for ax in axes:
            ax.tick_params(labelsize=tick_px * 0.75)

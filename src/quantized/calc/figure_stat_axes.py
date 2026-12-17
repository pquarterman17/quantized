"""The page's axis settings on a statistics figure (``text_fonts["axes"]``; the canvas twin is
``lib/statAxisView.ts`` and ``components/Stage/statAxisPaint.ts``).

The Stage reads the window's ``PlotView`` axis fields through ONE function and stamps the result
on its draws; the export request carries that same object as ``stat_axes`` and
``calc.figure_text_fonts.style_figure`` (the one call every flat and faceted statistics render
makes, before its layout) hands it here::

    {"x": SIDE, "y": SIDE, "frame": False | ["bottom", "left"] | None, "tickPx": 14 | None,
     "titlePx": 17 | None}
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

from matplotlib.container import BarContainer
from matplotlib.ticker import FixedLocator, FuncFormatter, LogLocator, MultipleLocator, NullLocator

from quantized.calc.axis_extras import apply_axis_extras
from quantized.calc.axis_style import DASHES, apply_axis_style
from quantized.calc.figure_dash import dash_pattern
from quantized.calc.figure_stat_page_marks import star_headroom
from quantized.calc.figure_ticks import axis_tick_formatter
from quantized.heavy_import import heavy_imports

__all__ = ["apply_stat_axes"]


def _main_axes(fig: Any) -> list[Any]:
    """The axes the screen's X and Y mean: every panel's own axes, but not a twin (a Pareto
    chart's right-hand percentage axis shares the plot's frame and draws no patch of its own)
    and not a marginal plot's histogram strips (the screen draws their bars only)."""
    strips = ("marginal-x-bars", "marginal-y-bars")
    return [
        ax for ax in fig.axes
        if ax.patch.get_visible() and not getattr(ax, "_qz_strip", False)
        and not any(c.get_gid() in strips for c in ax.get_children())
    ]


def _twin_axes(fig: Any, main: list[Any]) -> list[Any]:
    """The right-hand percentage axes that share a main axes' frame (no patch of their own)."""
    return [
        ax for ax in fig.axes
        if ax not in main and not ax.patch.get_visible()
        and any(ax.get_shared_x_axes().joined(ax, m) for m in main)
        and not any(
            c.get_gid() in ("marginal-x-bars", "marginal-y-bars") for c in ax.get_children()
        )
    ]


def _num(v: Any) -> float | None:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return float(v) if ok else None


def _title(axis: Any, side: Mapping[str, Any], pt: float | None, alone: bool) -> None:
    """The typed title, its style and the typed size, on whichever axes carries this axis' title
    (a lone axes takes the title even where the plot drew none: a half violin's group axis)."""
    text = side.get("title")
    label = axis.label
    if side.get("blank") is True:  # the page proves the title hidden: blank stays blank
        label.set_text("")
        return
    if isinstance(text, str) and text and (label.get_text() or alone):
        label.set_text(text)
    style = str(side.get("titleStyle") or "")
    if "italic" in style:
        label.set_fontstyle("italic")
    if "bold" in style:
        label.set_fontweight("bold")
    if pt is not None and label.get_text():
        label.set_fontsize(pt)


_BASES = {"log": 10.0, "ln": math.e, "log2": 2.0}


def _compact(v: float, _pos: int | None = None) -> str:
    """The canvas' tick label (`statRender.fmt`): four figures, an exponent beyond 1e-3..1e5."""
    if not math.isfinite(v):
        return "—"
    a = abs(v)
    if a != 0 and (a < 1e-3 or a >= 1e5):
        mant, exp = f"{v:.2e}".split("e")
        return f"{mant}e{exp[0]}{int(exp[1:])}"
    return format(float(f"{v:.4g}"), "g")


def _scale(ax: Any, which: str, side: Mapping[str, Any]) -> bool:
    """A log, ln or log2 axis: a value at or below zero is left out (bars start low)."""
    base = _BASES.get(str(side.get("scale")))
    if base is None:
        return False
    bars = any(isinstance(c, BarContainer) for c in ax.containers)
    kw: dict[str, Any] = {"base": base, "nonpositive": "clip" if bars else "mask"}
    (ax.set_xscale if which == "x" else ax.set_yscale)("log", **kw)
    return True


def _log_minor(ax: Any, axis: Any, which: str, side: Mapping[str, Any]) -> None:
    """Minor ticks of a log axis as the canvas draws them: 2..9 times a power, as many as asked."""
    base = _BASES[str(side.get("scale"))]
    raw = side.get("grid")
    grid: Mapping[str, Any] = raw if isinstance(raw, Mapping) else {}
    n = side.get("minor") if isinstance(side.get("minor"), int) else 0
    subs = range(2, min(int(n), math.ceil(base) - 2) + 2) if n else ()
    if grid.get("minor") and not n:  # minor grid lines, no minor ticks: every 2..9, no marks
        subs = range(2, math.ceil(base))
        ax.tick_params(axis=which, which="minor", length=0)
    loc: Any = NullLocator()
    if subs:
        loc = LogLocator(base=base, subs=[float(s) for s in subs], numticks=100)
    axis.set_minor_locator(loc)
    axis.set_minor_formatter(FuncFormatter(lambda _v, _p: ""))


def _log_minor_grid(ax: Any, which: str, grid: Mapping[str, Any]) -> None:
    """The minor grid of a log axis (`apply_axis_style` draws one on linear axes only)."""
    kind = str(grid.get("dash"))
    style: Any = DASHES.get(kind, "-")
    if kind not in DASHES and (pattern := dash_pattern(kind)) is not None:
        style = (0.0, tuple(pattern))
    color = grid.get("color")
    alpha = 0.5 if isinstance(color, str) else 0.15
    kw: dict[str, Any] = {"linestyle": style, "linewidth": 0.8, "alpha": alpha}
    if isinstance(color, str):
        kw["color"] = color
    ax.grid(True, which="minor", axis=which, **kw)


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
    if str(side.get("scale")) in _BASES:
        if not (fmt and axis_tick_formatter(fmt) is not None):
            axis.set_major_formatter(FuncFormatter(_compact))  # "100", not 10^2: the canvas' label
        _log_minor(ax, axis, which, side)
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
        if str(side.get("scale")) in _BASES:  # an end at or below zero cannot be a log axis' end
            a, b = (a if a and a > 0 else None), (b if b and b > 0 else None)
        lo, hi = (a if a is not None else lo), (b if b is not None else hi)
        if not hi > lo:  # a range that crosses itself is not drawn (the canvas keeps its own)
            lo, hi = sorted(cur)
        (ax.set_xlim if which == "x" else ax.set_ylim)(lo, hi)
    if side.get("reversed"):
        (ax.set_xlim if which == "x" else ax.set_ylim)(hi, lo)


_SIDES = ("bottom", "top", "left", "right")


def _frame_sides(ax: Any, frame: Any) -> None:
    """The plot's frame: ``False`` = left and bottom only (the page's axis box off), a list = those
    sides only (an imported page, F-1260; their tick marks go with a hidden line), else all four."""
    if frame is False:
        keep: tuple[str, ...] = ("bottom", "left")
    elif isinstance(frame, (list, tuple)) and frame:
        keep = tuple(s for s in _SIDES if s in frame)
    else:
        return
    for side in _SIDES:
        ax.spines[side].set_visible(side in keep)
    ax.tick_params(**{side: False for side in _SIDES if side not in keep})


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
            _scale(ax, which, side)
            _range(ax, which, side)
            _ticks(ax, axis, which, side, tick_px)
            grid = side.get("grid")
            if isinstance(grid, Mapping):
                fmt = {"grid": grid, "minor": side.get("minor")}
                apply_axis_style(ax, which, fmt, side=side_name)
                if grid.get("minor") and str(side.get("scale")) in _BASES:
                    _log_minor_grid(ax, which, grid)
        star_headroom(ax)  # the screen's axis may leave a page star no room over its bar here
        _frame_sides(ax, spec.get("frame"))
        if spec.get("band"):  # an Origin page's header band over the frame (calc.figure_stat_band)
            with heavy_imports("quantized.calc.figure_stat_band"):
                from quantized.calc.figure_stat_band import apply_header_band
            apply_header_band(ax, spec["band"])
    if tick_px is not None:  # one tick-label size for both axes
        for ax in axes:
            ax.tick_params(labelsize=tick_px * 0.75)
            refit = getattr(ax, "_qz_refit_labels", None)  # a Pareto's names are laid out over it
            if callable(refit):
                refit(tick_px * 0.75)
    for twin in _twin_axes(fig, axes):  # a Pareto's right axis takes the sizes too (F-931)
        if tick_px is not None:
            twin.tick_params(labelsize=tick_px * 0.75)
        if title_pt is not None and twin.yaxis.label.get_text():
            twin.yaxis.label.set_fontsize(title_pt)

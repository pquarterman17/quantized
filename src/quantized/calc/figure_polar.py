"""Polar publication figure: angle -> theta, value -> radius (matplotlib
``projection="polar"``).

The export twin of the Stage's polar canvas (``frontend/src/components/Stage/
PolarStageCore.tsx`` + ``lib/polar.ts``). Before this existed, "Export figure"
and "Copy figure" from the polar view sent an ordinary XY request and the
renderer drew a Cartesian figure -- silently wrong output. The canvas'
geometry is carried EXPLICITLY on the wire (``routes.export_figures_polar``)
rather than assumed here, so the two sides cannot disagree about it:

* ``theta_unit`` -- the unit the angle column is in (the canvas: degrees);
* ``direction`` -- ``"ccw"`` (the canvas: angle increases counter-clockwise)
  or ``"cw"``;
* ``zero`` -- where 0 sits: ``"E"`` (the canvas), ``"N"``, ``"W"``, ``"S"``; ``zero_deg``
  puts it at any screen angle (degrees counter-clockwise from east) and wins over ``zero``;
* ``label_unit`` -- the unit the spoke labels are written in: ``"deg"`` (the canvas) or ``"rad"``,
  fractions of pi (``radian_label``); the default caption names the same unit;
* ``spoke_step_deg`` -- the angle between two spokes (the canvas: 45);
* ``r_scale`` -- ``"linear"`` or ``"log"`` (the centre must then be positive; a value that
  is not positive has no place and breaks the line, as on the canvas);
* ``r_label_deg`` -- the screen angle of the radius labels (the canvas: 90, up), or
  ``"off"``;
* ``r_lim`` -- the radial range, CENTRE first. The canvas maps the shared
  minimum of every plotted channel to the centre and the maximum to the rim
  (``[0, 1]`` for a degenerate range) and CLAMPS values outside it
  (``radiusNorm``); ``None`` derives that same range here. Values are clamped
  to it here too, so a value below the centre never wraps through the origin
  (matplotlib's own behaviour for ``r < rmin``);
* ``r_ticks`` -- the radial grid rings (the canvas' ``niceTicks``), labelled
  along the screen-up direction as the canvas labels them. matplotlib drops
  a ring AT the centre, so that one label is drawn as text, as the canvas
  draws it -- with signed data the centre is not 0;
* spokes every 45 degrees with degree labels, as the canvas draws them.

Pure layer: ndarray in, bytes out; no fastapi/pydantic.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping, Sequence
from typing import Any, cast

import numpy as np
from matplotlib.projections.polar import PolarAxes
from matplotlib.ticker import FuncFormatter, NullFormatter, ScalarFormatter
from numpy.typing import ArrayLike, NDArray

from quantized.calc.figure import _plot_kwargs, style_rc
from quantized.calc.figure_axis_titles import apply_axis_titles
from quantized.calc.figure_greyscale import apply_greyscale
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_legend_hand import shrink_off_labels, usable_legend
from quantized.calc.figure_legend_name import plain_legend
from quantized.calc.figure_legend_order import draw_legend, tag_series_slots
from quantized.calc.figure_legend_outside import (
    clear_tick_labels,
    fit_outside_legend,
    fit_placed,
    keep_on_page,
)
from quantized.calc.figure_legend_polar import off_polar_labels
from quantized.calc.figure_legend_seat import fit_columns, seat_before_layout
from quantized.calc.figure_legend_seat_clear import settle
from quantized.calc.figure_marks import warn_marks_not_drawn
from quantized.calc.figure_overrides import legend_kwargs
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_ring_fit import RIM_GID
from quantized.calc.figure_skip_rows import drop_skipped_rows
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_text_fonts import apply_text_fonts

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
THETA_UNITS = ("deg", "rad")
DIRECTIONS = ("ccw", "cw")
# matplotlib's own theta-zero vocabulary; the angle each sits at on screen,
# measured counter-clockwise from east.
_ZERO_SCREEN_DEG = {"E": 0.0, "N": 90.0, "W": 180.0, "S": 270.0}
SPOKE_STEP_DEG = 45.0
# The canvas' ring-label format (PolarStageCore's `fmt`: 4 significant digits).
#: Points between the circle and the angle numbers (matplotlib's own pad is 6).
ANGLE_PAD_PT = 10.0
CENTRE_LABEL_FMT = "{:.4g}"
# The canvas' caption under the plot (PolarStageCore's `draw`).
DEFAULT_CAPTION = "angle (\N{DEGREE SIGN})  \N{MIDDLE DOT}  radius = value"
RADIAN_CAPTION = "angle (rad)  \N{MIDDLE DOT}  radius = value"


def radian_label(deg: float) -> str:
    """``deg`` degrees as a fraction of pi: 0, pi/6, pi/4 ... The first denominator 1 to 12
    that names it exactly; any other angle is written in radians to 3 significant digits.
    The canvas' ``polarOptions.radianLabel`` is the same rule
    (``tests/fixtures/wire/polar_options.json``)."""
    for q in range(1, 13):
        p = deg * q / 180.0
        if abs(p - round(p)) > 1e-9:
            continue
        n = round(p)
        if n == 0:
            return "0"
        return f"{'' if n == 1 else n}\N{GREEK SMALL LETTER PI}{'' if q == 1 else f'/{q}'}"
    return str(np.format_float_positional(float(f"{deg * math.pi / 180.0:.3g}"), trim="-"))


def radial_range(series: Sequence[ArrayLike]) -> tuple[float, float]:
    """The canvas' shared radial range: min/max of every finite value across
    all series, or ``(0, 1)`` when there is none or the range is degenerate
    (``PolarStageCore``'s ``vmin``/``vmax`` rule)."""
    lo, hi = np.inf, -np.inf
    for y in series:
        v = np.asarray(y, dtype=float)
        v = v[np.isfinite(v)]
        if v.size:
            lo, hi = min(lo, float(v.min())), max(hi, float(v.max()))
    if not np.isfinite(lo) or hi <= lo:
        return 0.0, 1.0
    return float(lo), float(hi)


def label_angle_deg(
    direction: str, zero: str, zero_deg: float | None = None, at: float = 90.0
) -> float:
    """The theta (degrees, in the axes' own frame) that points at screen angle ``at``
    (90: UP), where the canvas writes its ring labels."""
    sign = 1.0 if direction == "ccw" else -1.0
    zero_screen = _ZERO_SCREEN_DEG[zero] if zero_deg is None else zero_deg
    return ((at - zero_screen) * sign) % 360.0


def _rim_label_inside(
    ax: PolarAxes, rings: Sequence[float], hi: float, theta_deg: float, at: float
) -> None:
    """Draw the outermost ring's value INSIDE the circle (the canvas does: outside it would stand
    on the angle label of the spoke at the same ray). The other rings keep matplotlib's labels."""
    sf: Callable[[float], str]
    if ax.get_yscale() == "log":
        sf = CENTRE_LABEL_FMT.format
    else:
        linear = ScalarFormatter()
        linear.create_dummy_axis()
        linear.axis.set_view_interval(min(rings), max(rings))  # type: ignore[union-attr]
        linear.set_locs(list(rings))
        sf = linear
    tol = 1e-12 * max(1.0, abs(hi))

    def at_rim(t: float) -> bool:
        return bool(np.isclose(t, hi, rtol=0.0, atol=tol))

    if not any(at_rim(t) for t in rings):
        return
    # By VALUE, never by position: matplotlib drops the ring at the centre from its ticks, so a
    # list of texts would name every ring with its inner neighbour's value.
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _pos: "" if at_rim(v) else sf(v)))
    c, s = float(np.cos(np.radians(at))), float(np.sin(np.radians(at)))
    ax.annotate(
        sf(hi), xy=(np.radians(theta_deg), hi), xytext=(-4.0 if c > 1e-9 else 4.0, 0.0),
        textcoords="offset points", ha="right" if c > 1e-9 else "left",
        va="top" if s >= 0 else "bottom",
        gid=RIM_GID,
    )


def _validate(
    fmt: str, theta_unit: str, direction: str, zero: str, label_unit: str = "deg"
) -> None:
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if theta_unit not in THETA_UNITS:
        raise ValueError(f"theta_unit must be one of {THETA_UNITS}")
    if label_unit not in THETA_UNITS:
        raise ValueError(f"label_unit must be one of {THETA_UNITS}")
    if direction not in DIRECTIONS:
        raise ValueError(f"direction must be one of {DIRECTIONS}")
    if zero not in _ZERO_SCREEN_DEG:
        raise ValueError(f"zero must be one of {tuple(_ZERO_SCREEN_DEG)}")


def _clear_radial_title(fig: Any, ax: Any) -> None:
    """The radial title stands left of every angle label: matplotlib places it from the circle
    alone, so a long one printed over "180". The pad grows by the overlap, measured (points)."""
    if not ax.get_ylabel():
        return
    rend = fig.canvas.get_renderer()
    ax.apply_aspect()
    for axis in (ax.xaxis, ax.yaxis):  # places the numbers and the title: no draw of the figure
        axis.get_tightbbox(rend)
    title = ax.yaxis.label.get_window_extent(rend)
    hit = [
        box.x0 for t in ax.get_xticklabels()
        if t.get_text() and (box := t.get_window_extent(rend)).overlaps(title)
    ]
    if hit:
        over = (float(title.x1) - float(min(hit))) * 72.0 / fig.dpi
        ax.yaxis.labelpad += over + 3.0


def _title_on_page(fig: Any, ax: Any) -> None:
    """After a layout: a radial title past the left edge of the page comes back onto it. The
    layout measures a circle that stands in the middle of its slot and cannot see this. The
    circle moves right by that much into the room the page has free on its right, and gets
    smaller only by what that room does not give (the mirror of ``keep_on_page``)."""
    if not ax.get_ylabel():
        return
    rend, wide = fig.canvas.get_renderer(), float(fig.bbox.width)
    edge = rend.points_to_pixels(float(ax.yaxis.label.get_fontsize()) * 0.5)
    for _ in range(4):
        ax.apply_aspect()
        ax.yaxis.get_tightbbox(rend)  # places the title: no draw of the figure
        past = edge - float(ax.yaxis.label.get_window_extent(rend).x0)
        if past <= 0.5:
            return
        free = wide - edge - float(ax.get_tightbbox(rend).x1)
        less = past - min(past, max(0.0, free))
        box, slot = ax.get_position(), ax.get_position(True)
        ax.set_position((box.x0 + past / wide, slot.y0, box.width - less / wide, slot.height))


def _draw_legend(
    fig: Any, ax: PolarAxes, st: Any, legend: Mapping[str, Any] | None,
    text_fonts: Mapping[str, Any] | None, lines: Sequence[Any],
) -> None:
    """The legend as the screen draws it (``legend``: the switch, a corner of the circle's frame, a
    frame or figure fraction, a title; ``text_fonts["legend"]``: font and look). ``legend`` ``None``
    is the plain polar figure: one outside right when there are two curves or more. ``auto``
    stands outside to the right of the circle, where that legend has always stood."""
    tag_series_slots(lines)
    if legend is None:
        if len(lines) > 1:
            plain_legend(ax, frameon=st.legend_box, fontsize=st.legend_font_size, loc="upper left",
                         bbox_to_anchor=(1.05, 1.0))
        return
    legend = usable_legend(legend)
    spec = {**legend, "loc": "best" if legend.get("loc", "auto") == "auto" else legend["loc"]}
    kw = legend_kwargs(fig, ax, st, spec, n_series=len(lines))
    if kw is None:
        return
    if legend.get("loc", "auto") == "auto":
        kw.update(loc="upper left", bbox_to_anchor=(1.05, 1.0))
    draw_legend(ax, {"text_fonts": text_fonts, "legend": legend}, kw)
    apply_text_fonts(ax, text_fonts)


def render_polar_figure(
    theta: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    *,
    theta_unit: str = "deg",
    label_unit: str = "deg",
    direction: str = "ccw",
    zero: str = "E",
    zero_deg: float | None = None,
    spoke_step_deg: float = SPOKE_STEP_DEG,
    r_scale: str = "linear",
    r_label_deg: float | str | None = None,
    r_lim: tuple[float, float] | None = None,
    r_ticks: Sequence[float] | None = None,
    grid: bool = True,
    title: str = "",
    caption: str | None = None,
    r_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    series_styles: Sequence[Mapping[str, Any] | None] | None = None,
    legend: Mapping[str, Any] | None = None,
    text_fonts: Mapping[str, Any] | None = None,
    axis_titles: Mapping[str, Any] | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    transparent: bool = False,
    greyscale: bool = False,
    svg_text_as_paths: bool = False,
) -> bytes:
    """Render ``series`` (each ``(label, r)``) against the angle ``theta`` on
    polar axes and return the image bytes. See the module doc for the
    geometry fields. ``caption`` ``None`` = the canvas' own caption; ``""``
    omits it. ``r_label`` (the radial axis title) is omitted when empty.
    ``series_styles`` uses the single-figure vocabulary (``calc.figure.
    _plot_kwargs``); ``greyscale`` is the same print-safe ramp. Raises
    ``ValueError`` on an unknown format/unit/direction/zero or style, or an
    ``r_lim`` whose centre is not below its rim."""
    _validate(fmt, theta_unit, direction, zero, label_unit)
    if r_scale not in ("linear", "log"):
        raise ValueError("r_scale must be 'linear' or 'log'")
    if not 0.0 < spoke_step_deg <= 360.0:
        raise ValueError("spoke_step_deg must be in (0, 360]")
    lo, hi = r_lim if r_lim is not None else radial_range([y for _, y in series])
    if not (np.isfinite(lo) and np.isfinite(hi) and hi > lo):
        raise ValueError("r_lim must be two finite numbers, centre below rim")
    if r_scale == "log" and lo <= 0:
        raise ValueError("a log radius needs a positive centre")
    warn_marks_not_drawn(series_styles, "polar figures")
    if greyscale:
        series_styles = apply_greyscale(series_styles, len(series))
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    figsize = (width_in or st.fig_width_in, height_in or st.fig_height_in)
    th: NDArray[np.float64] = np.asarray(theta, dtype=float)
    if theta_unit == "deg":
        th = np.asarray(np.deg2rad(th), dtype=float)
    with render_scope(style_rc(st, {})):
        fig = new_figure(figsize=figsize)
        ax = cast(PolarAxes, fig.subplots(subplot_kw={"projection": "polar"}))
        if zero_deg is None:
            ax.set_theta_zero_location(cast(Any, zero))  # validated against _ZERO_SCREEN_DEG
        else:
            ax.set_theta_offset(np.radians(zero_deg))
        ax.set_theta_direction(1 if direction == "ccw" else -1)
        drawn: list[Any] = []
        for i, (label, y) in enumerate(series):
            spec = series_styles[i] if series_styles and i < len(series_styles) else None
            # Clamped like the canvas' radiusNorm; NaN stays NaN (a line break).
            r = np.clip(np.asarray(y, dtype=float), lo, hi)
            if r_scale == "log":  # no place for a value that is not positive: a line break
                r = np.where(np.asarray(y, dtype=float) > 0, r, np.nan)
            kw = _plot_kwargs(st.line_width, st.marker_size, spec)
            # Rows this series does not draw (a SIMS element's filled rows): the line joins them.
            th_i, r = drop_skipped_rows(th, r, spec)
            (line,) = ax.plot(th_i, r, label=safe_mathtext_label(label), **kw)
            drawn.append(line)
        if r_scale == "log":
            ax.set_rscale("log")
        ax.set_rlim(lo, hi)
        labelled = r_label_deg != "off"
        at = 90.0 if r_label_deg in (None, "off") else float(r_label_deg)
        up = label_angle_deg(direction, zero, zero_deg, at)
        if r_ticks is not None:
            rings = [float(t) for t in r_ticks if lo <= float(t) <= hi]
            ax.set_rticks(rings)
            # matplotlib never labels the ring AT the centre; the canvas does,
            # and with signed data the centre is not 0, so the label matters.
            tol = 1e-12 * max(1.0, abs(lo))
            at_centre = any(np.isclose(t, lo, rtol=0.0, atol=tol) for t in rings)
            if labelled and at_centre:
                ax.text(np.radians(up), lo, CENTRE_LABEL_FMT.format(lo), ha="center", va="center")
        if not labelled:
            ax.yaxis.set_major_formatter(NullFormatter())
        elif r_scale == "log":  # plain numbers, as the canvas writes them, not powers of ten
            ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _pos: CENTRE_LABEL_FMT.format(v)))
        if labelled:  # the rim's number inside the circle, not across it (automatic rings too)
            auto = r_ticks if r_ticks is not None else ax.get_yticks()
            _rim_label_inside(ax, [float(t) for t in auto if lo <= float(t) <= hi], hi, up, at)
        ax.set_rlabel_position(up)
        spokes = np.arange(0.0, 360.0 - 1e-9, spoke_step_deg)
        ax.set_thetagrids(
            spokes,
            [radian_label(d) if label_unit == "rad" else f"{d:g}\N{DEGREE SIGN}" for d in spokes],
        )
        # the angle numbers stand clear of the circle: at the 45-degree spokes the corner of a
        # label's box reaches in by 1 to 3 pt at matplotlib's own pad
        ax.tick_params(axis="x", pad=ANGLE_PAD_PT)
        ax.grid(grid)
        if title:
            ax.set_title(safe_mathtext_label(title))
        default = RADIAN_CAPTION if label_unit == "rad" else DEFAULT_CAPTION
        text = default if caption is None else caption
        if text:
            ax.set_xlabel(safe_mathtext_label(text))
        if r_label:
            ax.set_ylabel(safe_mathtext_label(r_label))
        _draw_legend(fig, ax, st, legend, text_fonts, drawn)
        apply_text_fonts(ax, text_fonts)  # the plot title's look, also with no legend
        # the caption's (X) and the radial title's (Y) look
        apply_axis_titles(fig, {"x": ax, "y": ax}, axis_titles)
        _clear_radial_title(fig, ax)  # off the angle labels, before anything is laid out

        def lay() -> None:  # the one layout: the circle in its room, its radial title on the page
            fig.tight_layout()
            _title_on_page(fig, ax)

        leg = ax.get_legend()
        dragged = hasattr(leg, "_qz_hand")  # it places itself: figure_legend_hand
        if dragged:
            fit_placed(fig, leg)
        above = getattr(leg, "_qz_above", None) is not None
        where = str((legend or {}).get("loc", "auto"))
        # a row of columns inside the frame (an imported layout): it takes no room from the
        # circle; it is fitted to the circle the layout gives and then stands off its labels
        rowed = (
            not above and getattr(leg, "_qz_by_row", False)
            and where not in ("auto", "custom") and not where.startswith("outside")
        )
        # right of the circle
        beside = (
            not (above or dragged or rowed) and getattr(leg, "_bbox_to_anchor", None) is not None
        )
        if beside:
            fit_outside_legend(fig, leg)
        if rowed:
            leg.set_in_layout(False)
        if not (above and seat_before_layout(fig, lay)):  # seated: the layout has left it room
            lay()
        if dragged:
            shrink_off_labels(fig, leg)
        if rowed:
            fit_columns(ax, leg)
            off_polar_labels(leg, settle(fig))
        if beside:
            if clear_tick_labels(fig, leg):
                lay()
            keep_on_page(fig, leg)
            _title_on_page(fig, ax)
        return savefig_bytes(
            fig, fmt, dpi=resolved_dpi, transparent=transparent, svg_text_as_paths=svg_text_as_paths
        )

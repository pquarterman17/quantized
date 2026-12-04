"""Figure property overrides (gap #11). Split out of ``calc.figure`` purely to
stay under the 500-line god-module ceiling (the same reason ``figure_break.py``
and ``figure_labels.py`` exist separately) -- the behavioural contract is still
``calc.figure``'s; ``_render_impl`` calls ``_validate_overrides`` up front and
``draw_series_axes`` calls ``_apply_overrides`` as its last step. Pure layer:
mapping in -> mutates the passed matplotlib Figure/Axes, no return value.

The one config object behind the property panels: every export property the
UI exposes lands in ``overrides``, patching the preset per-figure. Plain dict
(calc stays pydantic-free); unknown keys are ignored so old clients keep
working.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

import matplotlib as mpl
from matplotlib.lines import Line2D

from quantized.calc.figure_axis_titles import apply_axis_titles, validate_axis_titles
from quantized.calc.figure_decor import (
    _apply_ref_lines,
    _apply_region_shades,
    _validate_ref_lines,
    _validate_region_shades,
)
from quantized.calc.figure_fonts import validate_typography
from quantized.calc.figure_inset import validate_inset
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_layers import validate_layers
from quantized.calc.figure_layout import validate_page_pad
from quantized.calc.figure_legend_order import draw_legend
from quantized.calc.figure_logguard import off_log
from quantized.calc.figure_note_look import (
    frame_bbox,
    note_look_kwargs,
    validate_note_looks,
    with_look,
)
from quantized.calc.figure_note_text import corner_kwargs, corner_text, is_corner
from quantized.calc.figure_page_note import keep_on_page
from quantized.calc.figure_rich_notes import attach_note_runs, note_run_lines
from quantized.calc.figure_scale import drawable_lim
from quantized.calc.figure_shapes import _apply_shapes, _validate_shapes
from quantized.calc.figure_text_fonts import apply_text_fonts, apply_title_runs, validate_text_fonts

__all__ = ["_apply_overrides", "_validate_overrides", "apply_axis_shape_overrides", "legend_kwargs"]

_LEGEND_LOCS = frozenset({
    "best", "upper right", "upper left", "lower left", "lower right",
    "right", "center left", "center right", "lower center", "upper center",
    "center", "outside right", "outside top", "custom", "axes", "auto",
})

# ``auto`` (the screen's default legend placement): matplotlib's "best" while
# the palette's eight colours last, then a column outside the right edge, as
# the screen draws it. Columns hold at most this many entries.
_AUTO_INSIDE_MAX = 8
_OUTSIDE_COLUMN_ROWS = 18


_HEX_COLOUR = re.compile(r"#[0-9a-fA-F]{6}")


def _validate_overrides(ov: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on invalid override values (bad keys are ignored)."""
    legend = ov.get("legend")
    if legend is not None:
        loc = legend.get("loc")
        if loc is not None and loc not in _LEGEND_LOCS:
            raise ValueError(f"legend loc must be one of {sorted(_LEGEND_LOCS)}")
    ticks = ov.get("ticks")
    if ticks is not None:
        tdir = ticks.get("dir")
        if tdir is not None and tdir not in ("in", "out"):
            raise ValueError("ticks dir must be 'in' or 'out'")
    # y2_lim (secondary/right Y axis, MAIN y2-export-parity) mirrors x_lim/
    # y_lim's validation exactly, but is APPLIED separately by
    # figure_y2.render_with_secondary_axis (it targets the twinx axes, not
    # the single ``ax`` this module's _apply_overrides receives).
    for key in ("x_lim", "y_lim", "y2_lim"):
        lim = ov.get(key)
        if lim is not None and (not isinstance(lim, (list, tuple)) or len(lim) != 2):
            raise ValueError(f"{key} must be a [lo, hi] pair (null member = auto)")
    margins = ov.get("margins")
    if margins is not None:
        for side in ("left", "right", "top", "bottom"):
            v = margins.get(side)
            if v is not None and not 0.0 <= float(v) <= 1.0:
                raise ValueError("margins are figure fractions in [0, 1]")
    if ov.get("exchange_xy") is not None:  # Plot > Exchange X-Y axes (calc.figure_orient)
        if not isinstance(ov["exchange_xy"], bool):
            raise ValueError("exchange_xy must be true or false")
        if ov["exchange_xy"] and ov.get("x_breaks"):
            raise ValueError("exchange_xy is not supported together with x_breaks")
    if ov.get("overlays") and ov.get("x_breaks"):  # the broken figure never draws them
        raise ValueError("overlays are not supported together with x_breaks")
    if ov.get("point_labels") and ov.get("x_breaks"):  # likewise (calc.figure_point_labels)
        raise ValueError("point_labels are not supported together with x_breaks")
    validate_page_pad(ov.get("page_pad"))  # Page setup margins (calc.figure_layout)
    validate_typography(ov)  # per-element font sizes (calc.figure_fonts)
    breaks = ov.get("x_breaks")
    if breaks is not None:
        if not isinstance(breaks, (list, tuple)) or len(breaks) == 0:
            raise ValueError("x_breaks must be a non-empty list of [lo, hi] pairs")
        prev_hi: float | None = None
        for b in breaks:
            if not isinstance(b, (list, tuple)) or len(b) != 2:
                raise ValueError("each x_breaks entry must be a [lo, hi] pair")
            lo, hi = float(b[0]), float(b[1])
            if not lo < hi:
                raise ValueError("each x_breaks entry must have lo < hi")
            if prev_hi is not None and lo < prev_hi:
                raise ValueError("x_breaks entries must be sorted and non-overlapping")
            prev_hi = hi
    _validate_shapes(ov.get("shapes"))
    validate_note_looks(ov.get("annotations"))
    validate_axis_titles(ov.get("axis_titles"))
    validate_text_fonts(ov.get("text_fonts"))
    _validate_ref_lines(ov.get("ref_lines"))
    _validate_region_shades(ov.get("region_shades"))
    if ov.get("inset") is not None:
        validate_inset(ov["inset"])
    if ov.get("layers") is not None:
        validate_layers(ov["layers"])


def apply_axis_shape_overrides(
    ax: Any, st: Any, ov: Mapping[str, Any], *, lim_keys: tuple[str, ...]
) -> None:
    """Spine visibility + explicit axis limits (only ``lim_keys``) + grid
    on/off -- factored out of ``_apply_overrides`` (fix-round R3) so
    ``calc.figure_facets`` can apply the SAME spines/x_lim/grid logic to a
    facet panel without a parallel reimplementation, restricted to
    ``lim_keys=("x_lim",)`` (no ``y_lim``) -- the subset the screen's own
    facet grid (``useMultiPanelStage.ts``) actually honors per panel."""
    spines = ov.get("spines")
    if spines is not None:
        for side in ("top", "right", "left", "bottom"):
            if side in spines:
                ax.spines[side].set_visible(bool(spines[side]))

    for key in lim_keys:
        lim = ov.get(key)
        if lim is not None:
            lo, hi = lim
            # A side <= 0 on a log or reciprocal axis is auto (drawable_lim).
            lo_f, hi_f = drawable_lim(
                ax, key[0], None if lo is None else float(lo), None if hi is None else float(hi)
            )
            if lo_f is None and hi_f is None:
                continue
            setter = ax.set_xlim if key == "x_lim" else ax.set_ylim
            if (lo_f is None) != (hi_f is None):
                # Half-open (a blank GUI field = auto for that side): the
                # None side keeps matplotlib's autoscale. A typed side that
                # would cross it falls back to full autoscale -- the canvas'
                # rule (frontend lib/canvasLims.ts), never an inverted axis.
                auto_lo, auto_hi = ax.get_xlim() if key == "x_lim" else ax.get_ylim()
                if not (auto_lo if lo_f is None else lo_f) < (auto_hi if hi_f is None else hi_f):
                    continue
            setter(lo_f, hi_f)

    # The screen's reversed x (IR wavenumber convention, frontend
    # `PlotView.xReversed`). After the limits, which set ascending; a
    # descending x_lim already inverted the axis and is left as it is.
    if ov.get("x_reversed") and not ax.xaxis_inverted():
        ax.invert_xaxis()

    if "grid" in ov:
        # matplotlib treats ``grid(False, alpha=...)`` as "line properties were
        # supplied, so turn the grid ON" (with a UserWarning): a plot whose grid
        # is off on screen (Preferences > Plot > Grid lines, or the Grid toggle)
        # exported WITH a grid. Off passes no line properties.
        if ov["grid"]:
            ax.grid(True, which="both", alpha=st.grid_alpha or 0.3)
        else:
            ax.grid(False, which="both")


def legend_kwargs(
    fig: Any, ax: Any, st: Any, legend: Mapping[str, Any], *, n_series: int
) -> dict[str, Any] | None:
    """The ``ax.legend`` keyword arguments a ``legend`` override asks for, or
    ``None`` when it asks for no legend. Shared with ``calc.figure_y2``, which
    rebuilds ONE legend over both axes with this same placement and title."""
    show = legend.get("show")
    # A legend TITLE (Origin's bold legend header, decode-plan #52) forces
    # the legend on even for a single series — the header is the point.
    title = legend.get("title")
    if not ((show is None and (n_series > 1 or title)) or show):
        return None
    frame = bool(legend.get("frame", st.legend_box))
    loc = str(legend.get("loc", "best"))
    kw: dict[str, Any] = {"frameon": frame, "fontsize": st.legend_font_size}
    if title:
        kw["title"] = str(title)
        kw["alignment"] = "left"  # the canvas' title is left-aligned, in the rows' own weight
    if loc == "auto":
        loc = "outside right" if n_series > _AUTO_INSIDE_MAX else "best"
        if loc == "outside right":
            kw["ncols"] = -(-n_series // _OUTSIDE_COLUMN_ROWS)
    if loc == "outside right":
        kw.update(loc="center left", bbox_to_anchor=(1.02, 0.5))
    elif loc == "outside top":
        kw.update(loc="lower center", bbox_to_anchor=(0.5, 1.02), ncols=max(1, n_series))
    elif loc == "custom":
        # #14 drag-to-place: anchor is a figure-fraction (fx, fy).
        anchor = legend.get("anchor") or (0.5, 0.5)
        kw.update(
            loc="center",
            bbox_to_anchor=(float(anchor[0]), float(anchor[1])),
            bbox_transform=fig.transFigure,
        )
    elif loc == "axes":
        # decode-plan #52: a frame-anchored Origin legend. The anchor is
        # an AXES fraction -- Origin's legend frame fraction IS the axes
        # fraction, so this is EXACT (ax.transAxes), not the lossy
        # figure-space conversion "custom" uses. It is the box TOP-LEFT
        # with fy measured DOWN from the top (screen convention, see
        # PlotView.legendFrameXY) -> flip to matplotlib's bottom-origin
        # axes fraction and pin the legend's upper-left corner there.
        anchor = legend.get("anchor") or (0.0, 0.0)
        kw.update(
            loc="upper left",
            bbox_to_anchor=(float(anchor[0]), 1.0 - float(anchor[1])),
            bbox_transform=ax.transAxes,
        )
    else:
        kw["loc"] = loc
    return kw


def _apply_overrides(
    fig: Any, ax: Any, st: Any, ov: Mapping[str, Any], *, n_series: int
) -> None:
    """Apply the post-plot override properties (legend / ticks / spines /
    limits / margins / grid / annotations). rc-level properties (fonts, tick
    direction/length) are folded into the rc context by the caller."""
    legend = ov.get("legend")
    if legend is not None:
        kw = legend_kwargs(fig, ax, st, legend, n_series=n_series)
        if kw is not None:
            draw_legend(ax, ov, kw)  # top trace first under a waterfall
        elif ax.get_legend() is not None:
            ax.get_legend().remove()

    ticks = ov.get("ticks")
    if ticks is not None and ticks.get("minor"):
        ax.minorticks_on()

    apply_axis_shape_overrides(ax, st, ov, lim_keys=("x_lim", "y_lim"))
    # The axis titles' Format + drag (calc.figure_axis_titles); a twinx's own
    # y2 title is styled by calc.figure_y2, which owns that axes.
    apply_axis_titles(fig, {"x": ax, "y": ax}, ov.get("axis_titles"))
    # The legend and the plot title font (calc.figure_text_fonts).
    apply_text_fonts(ax, ov.get("text_fonts"))
    apply_title_runs(ax, ov.get("text_fonts"))  # runs inside the plot title (P47)

    # Export-fidelity gap (2026-08-11): region shades paint first (they must
    # sit BEHIND the grid/data -- see figure_decor's zorder doc), then
    # reference lines, both ahead of the annotations/margins/shapes sweep
    # below. `ov["region_shades"]` here is ALREADY axis-1-filtered by
    # `figure_y2.render_with_secondary_axis` when a secondary axis exists;
    # a single-axes render sees the full list, including any axis-1 entries
    # (the documented fallback -- see figure_decor.py's header).
    _apply_region_shades(ax, ov.get("region_shades"))
    _apply_ref_lines(ax, ov.get("ref_lines"))

    for i, raw_ann in enumerate(ov.get("annotations", [])):
        ann = with_look(raw_ann)  # the editor's nested look, as the flat keys
        # MAIN #18: a per-annotation `size` (points on the wire: the view->
        # override mapper converts the canvas px, the pointer tool's corner-handle
        # font-size resize) wins over the property panel's global
        # font_size override -- matches the screen, where each annotation's
        # OWN size (Annotation.size) always overrides the plot's base font.
        size = ann.get("size")
        ann_kw: dict[str, Any] = {}
        x, y = float(ann.get("x", 0.0)), float(ann.get("y", 0.0))
        if ann.get("anchor") != "page" and off_log(ax, x, y):
            continue  # no place on a log axis (F-505)
        if ann.get("anchor") == "page":
            # MAIN #21: page-anchored on screen (CANVAS fractions, x
            # rightward/y DOWNWARD -- see Annotation.anchor's doc) -> figure
            # fraction placement (x rightward/y UPWARD) rather than
            # axes-data coords, so the label stays pinned to the same page
            # position independent of the axes' data range. The Y AXIS IS
            # FLIPPED between the two conventions -- canvas y=0 is the top,
            # figure fraction y=0 is the bottom -- so `1 - y` is required,
            # not optional. Canvas fractions and matplotlib figure fractions
            # are NOT geometrically identical (the canvas includes the axes
            # margins at a different proportion than matplotlib's own
            # figure margins) -- this is deliberately Origin-parity-in-
            # spirit (pin to the page, stay put through zoom/pan), not
            # pixel-identical placement between screen and export.
            ann_kw["xycoords"] = "figure fraction"
            y = 1.0 - y
        frame = ann.get("frame")
        fontsize = float(size) if size else float(ov.get("font_size", st.font_size))
        run_lines = note_run_lines(ann.get("rich"), str(ann.get("text", "")))  # colour / size / ...
        if frame and not run_lines:
            # MAIN #27 "text box": a bbox behind the annotation text (calc.figure_note_look).
            ann_kw["bbox"] = frame_bbox(frame, fontsize)
        # The canvas marks every annotation's anchor with a 3 px dot and sets
        # the label 6 px right of it, its bottom 2 px above (uplotOverlays'
        # annotationLayout); 1 CSS px = 0.75 pt.
        # `dot: false` (new plain text / text boxes) hides it, as on screen;
        # absent = dot, so every older figure keeps its look.
        # A corner note (an imported Origin text box) has neither: its top-left corner is the point.
        corner = is_corner(ann)
        if ann.get("dot") is not False and not corner:
            _anchor_dot(fig, ax, i, x, y, page=ann.get("anchor") == "page")
        note_text = str(ann.get("text", ""))
        if corner:
            note_text = corner_text(note_text)
        place: dict[str, Any] = (
            corner_kwargs(ann.get("corner"))
            if corner
            else {"xytext": (4.5, 1.5), "textcoords": "offset points", "va": "bottom"}
        )
        colour = ann.get("color")
        if isinstance(colour, str) and _HEX_COLOUR.fullmatch(colour):  # an imported note's own
            ann_kw["color"] = colour
        note = ax.annotate(
            safe_mathtext_label(note_text),
            xy=(x, y),
            fontsize=fontsize,
            **place,
            **note_look_kwargs(ann),
            **ann_kw,
        )
        if ann.get("anchor") == "page":
            keep_on_page(fig, note, x, y)
        if run_lines:
            attach_note_runs(note, run_lines, frame)  # the overlay draws the runs and the frame

    margins = ov.get("margins")
    if margins is not None:
        fig.subplots_adjust(
            left=margins.get("left"),
            right=None if margins.get("right") is None else 1.0 - float(margins["right"]),
            top=None if margins.get("top") is None else 1.0 - float(margins["top"]),
            bottom=margins.get("bottom"),
        )

    # MAIN #27: shapes paint LAST -- on top of everything else this sweep
    # drew (annotations included), matching export intent: shapes mark up
    # the finished figure.
    _apply_shapes(fig, ax, ov.get("shapes"), float(ov.get("font_size", st.font_size)))


def _anchor_dot(fig: Any, ax: Any, i: int, x: float, y: float, *, page: bool) -> None:
    """Annotation ``i``'s anchor dot, in the text colour: the canvas' 3 px dot
    (6 px across = 4.5 pt). ``add_artist`` rather than ``plot`` so an anchor
    outside the data never widens the autoscaled axes; ``gid`` names it in
    the SVG."""
    ax.add_artist(Line2D(
        [x], [y], marker="o", markersize=4.5, linestyle="none",
        color=mpl.rcParams["text.color"], markeredgewidth=0,
        transform=fig.transFigure if page else ax.transData, clip_on=False,
        gid=f"annotation_dot_{i}",
    ))

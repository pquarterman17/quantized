"""Multi-panel figure page composition (GOTO #4): N different plots -> ONE page.

Pure layer: panel data in -> image bytes out. Composes pre-built panels (each
the same ``(x, series)`` payload ``calc.figure`` renders singly) onto a single
matplotlib page: a rows x cols grid with optional per-panel row/col spans,
journal-style panel labels ("(a)", "(b)", ... -- auto-generated in row-major
placement order, or overridden per panel), and ONE style preset applied
page-wide. This is the "Figure 1(a)-(d)" workflow with zero external
post-processing: PDF / SVG vector by default, PNG / TIFF raster at a chosen
DPI (the low-DPI PNG render doubles as the composer UI's preview image).

The per-axes rendering body is shared with the single-figure renderer via
``figure.draw_series_axes``, so a panel on a page looks exactly like its
single-figure export. Every user-supplied string (panel titles, axis labels,
series labels, panel labels) is routed through the GOTO #5 rich-text guard
(``figure_labels.safe_mathtext_label``): valid ``$...$`` mathtext renders,
invalid markup degrades to literal text -- an export must never error on a
label. Two single-figure overrides are page-incompatible and rejected with a
clear ``ValueError`` (-> 422 at the route): per-panel ``x_breaks`` (the break
renderer owns its own figure) and per-panel ``margins`` (page layout is
constrained-layout, figure-level).

F3.5 layout controls (gap, link/unlink, alignment, resize mode) are pure
math in the sibling module ``calc.figure_page_layout`` -- see its doc.

FREE PAGE-COORDINATE PLACEMENT (#54 residual): when every panel carries a
``page_rect`` (page-normalized ``(x, y, w, h)``, TOP-LEFT origin -- the
frontend's ``NormalizedFrameRect`` convention, e.g. a decoded Origin page
layout), panels are placed with ``fig.add_axes`` at their true page
coordinates instead of the ``rows``/``cols`` gridspec; ``rows``/``cols`` are
then accepted but unused. Some panels with a ``page_rect`` and some without is a MIXED page:
the pinned stand at their rects, the rest keep their grid cells, and the auto labels run in
reading order by position (``figure_page_place``). Unlike the grid path, overlapping rects are
ALLOWED (Origin layers can legitimately overlap).

FACETED PANELS (F4.4 follow-up, 2026-08-24): a panel whose ``PagePanel.facets``
is set draws as a REAL VECTOR sub-grid of matplotlib Axes inside its cell --
``calc.figure_page_facets.draw_facet_panel_cell``, a sibling module (kept
separate to stay under this module's own 500-line ceiling) that reuses
``calc.figure_facets.draw_facet_grid``'s shared per-panel drawing core, so a
faceted cell renders identically to the standalone facet export, just inside
one page cell instead of its own figure. No raster embed anywhere on the
page: PDF/SVG page exports stay true vector even with a faceted panel.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from functools import partial
from typing import Any

from numpy.typing import ArrayLike

from quantized.calc import figure_page_bands as fpb
from quantized.calc import figure_page_fit as fpf
from quantized.calc import figure_page_layout as fpl
from quantized.calc import figure_page_mixed as fpm
from quantized.calc import figure_page_place as fpq
from quantized.calc import figure_page_scale as fps
from quantized.calc import figure_page_text_fit as fpt
from quantized.calc.figure import style_rc
from quantized.calc.figure_legend_seat import (
    seat_before_layout,
    settle_legends,
    unseated_hidden,
)
from quantized.calc.figure_note_frame import keep_notes_in_frame
from quantized.calc.figure_page_auto_labels import clear_auto_labels, letters_collide
from quantized.calc.figure_page_build import _build_page_figure
from quantized.calc.figure_page_ink import ink_page_labels, page_ink_rc
from quantized.calc.figure_page_label_guard import guard_page_labels, title_note
from quantized.calc.figure_page_labels import clear_labels_of_titles
from quantized.calc.figure_page_note_page import keep_notes_on_page
from quantized.calc.figure_page_panel_labels import _LABEL_TEMPLATES, panel_label
from quantized.calc.figure_page_panel_titles import (
    draw_panel_titles,
    room_for_titles,
    titles_lost,
)
from quantized.calc.figure_page_shared import SHARED_GAP, add_page_legend, share_inner_axes
from quantized.calc.figure_page_stat import fit_stat_labels
from quantized.calc.figure_page_title_clear import keep_y_titles_off_frames
from quantized.calc.figure_page_validate import _validate_page, _validate_page_rects
from quantized.calc.figure_render import render_scope, savefig_bytes
from quantized.calc.figure_shared_title import share_titles
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["PagePanel", "panel_label", "render_figure_page"]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
_LABEL_POSITIONS = ("nw", "ne", "outside")


@dataclass(frozen=True)
class PagePanel:
    """One panel of a figure page: the same ``(x, series)`` payload
    ``calc.figure`` renders singly, plus its grid placement. ``label=None``
    means auto ("(a)", "(b)", ... in row-major placement order); ``label=""``
    suppresses the label on this panel only."""

    x: ArrayLike
    series: Sequence[tuple[str, ArrayLike]]
    row: int
    col: int
    row_span: int = 1
    col_span: int = 1
    title: str = ""
    x_label: str = ""
    y_label: str = ""
    x_log: bool = False
    y_log: bool = False
    # MAIN #12: linear/log/reciprocal, source of truth when set; x_log/y_log
    # are the back-compat fallback (see figure_scale.resolve_axis_scale).
    x_scale: str | None = None
    y_scale: str | None = None
    # MAIN #24: tick-label number format ({"mode": ..., "digits": ...}, AxisFormat-shaped) -- each
    # panel carries its OWN, mirroring the screen (a page composes independently-configured views).
    x_fmt: Mapping[str, Any] | None = None
    y_fmt: Mapping[str, Any] | None = None
    x_step: float | None = None
    y_step: float | None = None
    series_styles: Sequence[Mapping[str, Any] | None] | None = None
    overrides: Mapping[str, Any] | None = None
    label: str | None = None
    # #54 residual: page-normalized (x, y, w, h), TOP-LEFT origin. When every panel on the page
    # sets this, render_figure_page places panels at their true page coordinates instead of the
    # rows/cols grid -- see the module docstring. None (the default) keeps the grid path
    # byte-identical.
    page_rect: tuple[float, float, float, float] | None = None
    # Secondary (right) Y axis, matplotlib twinx (GUI_INTERACTION #12 slice
    # 4c) -- mirrors calc.figure._render_impl's y2 params verbatim (see its
    # own doc): `y2_mask` is parallel to `series`, True marks a channel drawn
    # on the secondary axis via a real `Axes.twinx()`
    # (`figure_y2.draw_secondary_axes`, reused so a doubleY panel on a page
    # looks exactly like its single-figure export). None/all-False (the
    # default) is today's single-axis behaviour, byte-identical. A fixed
    # secondary range rides `overrides["y2_lim"]`; minor ticks ride
    # `overrides["ticks"]["minor"]` -- same as the single-figure path, no new
    # override keys. Rejected together with `x_breaks` (that combination is
    # already impossible: `_validate_panel_overrides` rejects any `x_breaks`
    # override on a page panel outright).
    y2_mask: Sequence[bool] | None = None
    y2_label: str = ""
    y2_scale: str | None = None
    y2_fmt: Mapping[str, Any] | None = None
    y2_step: float | None = None
    # Per-series error spans, parallel to `series` (FigureRequest.error_spans).
    error_spans: Sequence[Mapping[str, Any] | None] | None = None
    # F4.4 follow-up (2026-08-24): a faceted panel's RESOLVED small-multiples
    # data -- the same reshaped panel-dict list `calc.figure_facets.
    # render_facets_figure` takes (`routes.export_figures_facets._facet_panels`
    # builds it from the wire `FigureFacet` list, shared by both the
    # standalone `/figure` facet branch and `routes.export_page`). When set,
    # the panel is drawn as a REAL VECTOR sub-grid of matplotlib Axes inside
    # this cell -- `calc.figure_page_facets.draw_facet_panel_cell`, reusing
    # `calc.figure_facets.draw_facet_grid`'s shared per-panel core -- instead
    # of the ordinary single-Axes `draw_panel` path below. `x`/`series` are
    # unused (pass empty placeholders); `x_scale`/`y_scale`/`x_log`/`y_log`/
    # `x_fmt`/`y_fmt`/`overrides` (x_lim/grid) apply to EVERY sub-panel, same
    # as the standalone facet renderer; `title` becomes the CELL's own
    # (centered) title on the invisible cell-frame axes; `x_label`/`y_label`
    # place on the sub-grid's bottom-row/first-column axes (see
    # `calc.figure_page_facets`'s own doc for why). The page-level panel
    # LETTER (`label`/auto-sequence) still applies, anchored on that same
    # cell-frame axes -- same mechanism every other panel's letter uses.
    # Replaces the pre-round PNG/`imshow` raster embed (R2, fix round 3).
    facets: list[dict[str, Any]] | None = None
    # PRIMARY_SOFTWARE_AUDIT_PLAN P3.3 review fix (F1): print-safe export,
    # PER PANEL -- a page can freely mix a greyscale panel next to a
    # coloured one, so this is not a page-wide switch like `style`. Mirrors
    # `calc.figure._render_impl`'s own `greyscale` verbatim: rewrites
    # `series_styles` via `apply_greyscale` before `draw_panel` draws,
    # covering the flat/y2 paths the same way the single-figure route does.
    # A faceted panel (`facets` set) honours it too (U2), through its own
    # path: `calc.figure_page_facets` hands it to `draw_facet_grid`, which
    # greys the facet series' styles grid-wide (`greyscale_facet_panels`).
    greyscale: bool = False
    hide_x: bool = False  # x numbers and title blanked: the x axis is shared with the panel below
    page_labels: Sequence[Mapping[str, Any]] | None = None  # F-368, see figure_page_labels
    panel_title: Mapping[str, Any] | None = None  # its own title, figure_page_panel_titles
    origin_text: Mapping[str, float] | None = None  # Origin's text sizes (pt), figure_page_scale
    # Link GROUPS (``figure_page_layout.group_share_targets``): panels naming the same group share
    # that axis. None = none; the page-wide ``link_x`` / ``link_y`` is one group of every panel.
    link_x: str | None = None
    link_y: str | None = None
    frame: Mapping[str, Any] | None = None  # a frame of its own round the plot area (P91)
    # A statistics panel (an Origin violin layer, F-564): ``draw_statplot_axes``'s arguments (kind,
    # data, labels, title, marks, colours, ...); ``x``/``series`` are unused. Drawn by the SAME
    # function the statplot figure route uses (``figure_page_panel.draw_panel``).
    stat: Mapping[str, Any] | None = None
    # A picture snapshot or values table (``figure_page_block``); ``x``/``series`` are unused.
    block: Mapping[str, Any] | None = None
    caption: str = ""  # printed under a plot panel (figure_page_caption); blocks carry their own
    # ``page_rect`` is the box the app gave this panel, never moved by the user: a free page may
    # pull its frame in so its numbers and titles fit (figure_page_text_fit). False = placed by the
    # user (or saved before this flag existed): kept exactly, a collision is said, not cured.
    rect_auto: bool = False


def _rect_sort_key(p: PagePanel) -> tuple[float, float, float]:
    """Top-to-bottom, left-to-right by ``page_rect`` (y, x), the larger first on a tie -- the free-
    placement auto-label order, and the draw order: an inset that shares its parent's corner still
    follows the parent. Caller guarantees ``page_rect`` is set (only used once every panel on the
    page has one)."""
    assert p.page_rect is not None
    return (p.page_rect[1], p.page_rect[0], -p.page_rect[2] * p.page_rect[3])


def render_figure_page(
    panels: Sequence[PagePanel],
    *,
    rows: int,
    cols: int,
    fmt: str = "pdf",
    style: str = "default",
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    label_format: str = "(a)",
    label_pos: str = "nw",
    row_gap: float | None = None,
    col_gap: float | None = None,
    link_x: bool = False,
    link_y: bool = False,
    align_labels: bool = False,
    resize_mode: str = "constrained",
    shared_axes: bool = False,  # hide the inner panels' repeated numbers and titles when linked
    page_legend: bool = False,  # one legend below the page in place of each panel's own
    svg_text_as_paths: bool = False,  # glyphs as outlines -- see savefig_bytes
    stack: bool = False,
    origin_page: Mapping[str, Any] | None = None,  # Origin's page scale, figure_page_scale
    background: str | None = None,  # the page's background colour (#rrggbb); None = the figure's
) -> bytes:
    """Compose ``panels`` onto one rows x cols page and render to image bytes.

    ``fmt`` is ``pdf`` / ``svg`` (vector, the default convention) or ``png`` /
    ``tiff`` (raster at ``dpi``; ``None`` = the preset's calibrated dpi).
    ``style`` names a publication preset applied page-wide (fonts, line
    widths, box/ticks/grid). Page size: ``width_in`` defaults to the preset's
    figure width -- the journal-column convention the preset encodes (``aps``
    8.6 cm ~ 3.39 in single column; ``aps_double`` 17.8 cm ~ 7.0 in double
    column, the APS sizes) -- and ``height_in`` defaults to the preset's
    stated height (APS double 17.8 x 6.5 cm) times ``rows`` -- that height is
    one row of panels, so a 1x2 page stays 6.5 cm and a 2x2 page is 13 cm.
    ``label_format`` / ``label_pos``
    control the auto panel labels (see :func:`panel_label`, :func:`_place_label`);
    a panel's explicit ``label`` wins over the auto sequence. Raises
    ``ValueError`` on any invalid spec (unknown format/style/label options,
    empty grid, out-of-bounds or overlapping panels).

    #54 residual: when every panel sets ``page_rect``, panels are placed at
    their true page coordinates instead of the ``rows``/``cols`` grid (see
    the module docstring); ``rows``/``cols`` are then accepted but unused,
    and overlapping rects are allowed. A MIXED page (some panels pinned by a ``page_rect``, the
    rest in grid cells) places each as it says.

    F3.5 layout controls (see ``calc.figure_page_layout``): ``row_gap``/
    ``col_gap`` are gridspec spacing fractions (``None`` = engine default);
    ``link_x``/``link_y`` share every panel's x/y-axis limits ("link all");
    ``align_labels`` calls ``fig.align_labels()``; ``resize_mode`` picks the
    layout engine (``"constrained"`` default / ``"tight"`` / ``"none"``).
    All five default to today's exact rendering; free placement ignores
    ``row_gap``/``col_gap``/``resize_mode`` but still honors the links.

    ``stack`` (plot audit round 4) lays the page out as the Stage's
    per-channel stack: one grid column, x tick labels and title on the bottom
    panel only (the canvas blanks them above), and a default height of a
    third of the preset's figure per panel, never under one figure -- the
    canvas splits ONE window, so a row per figure would stretch the page.
    """
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if label_pos not in _LABEL_POSITIONS:
        raise ValueError(f"label_pos must be one of {_LABEL_POSITIONS}")
    if label_format != "none" and label_format not in _LABEL_TEMPLATES:
        allowed = (*_LABEL_TEMPLATES, "none")
        raise ValueError(f"label_format must be one of {allowed}")
    fpl.validate_layout(row_gap, col_gap, resize_mode)

    has_rect = [p.page_rect is not None for p in panels]
    free_placement = bool(panels) and all(has_rect)  # every panel pinned: no grid at all
    mixed = any(has_rect) and not free_placement  # some pinned, the rest in their grid cells
    if free_placement:
        _validate_page_rects(panels)
    elif mixed:
        _validate_page(rows, cols, [p for p in panels if p.page_rect is None])
        _validate_page_rects([p for p in panels if p.page_rect is not None])
    else:
        _validate_page(rows, cols, panels)
    if stack and (any(has_rect) or cols != 1):
        raise ValueError("a stack page is one column of grid panels")

    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)

    w = float(width_in) if width_in is not None else st.fig_width_in
    if free_placement:
        # rows/cols are meaningless in free placement -- no grid-cell aspect
        # to preserve, so height falls back to the preset's own aspect.
        h = float(height_in) if height_in is not None else st.fig_height_in
    elif height_in is None and stack:
        h = max(st.fig_height_in, st.fig_height_in * rows / 3)
    else:
        # The preset's stated height (APS double column 17.8 x 6.5 cm) is ONE
        # ROW of panels: a page scales it by rows only. It used to scale by
        # rows/cols too, halving a 1x2 page to 17.8 x 3.25 cm.
        h = (
            float(height_in)
            if height_in is not None
            else w * (st.fig_height_in / st.fig_width_in) * rows
        )
    if w <= 0 or h <= 0:
        raise ValueError("width_in and height_in must be positive")

    # Placement order defines the auto-label sequence: row-major grid cell,
    # or top-to-bottom/left-to-right by page_rect (y, x) in free placement.
    if free_placement:
        ordered = sorted(panels, key=_rect_sort_key)
    elif mixed:  # reading order by position: a cell panel stands where its cell's plot area is
        ordered = fpq.reading_order(panels, rows, cols)
    else:
        ordered = sorted(panels, key=lambda p: (p.row, p.col))
    scale = fps.parse_page_scale(origin_page)
    f = scale.factor(w) if scale else None  # Origin's points -> this page's (figure_page_scale)
    st_page = st
    page_ov: dict[str, Any] = {}
    text = next((p.origin_text for p in ordered if p.origin_text), None) if f is not None else None
    if f is not None:
        st_page, page_ov = fps.scaled_style(st, text, f)
    if shared_axes and not free_placement and resize_mode != "tight":  # tighter gaps
        if link_y and col_gap is None:
            col_gap = SHARED_GAP
        if link_x and row_gap is None:
            row_gap = SHARED_GAP
    if page_legend and (free_placement or resize_mode != "constrained"):
        raise ValueError("the page legend needs grid placement and the constrained resize mode")
    layer = {id(p): k for k, p in enumerate(panels)}  # later layers paint above

    base = list(ordered)

    def make_raw(od: Sequence[PagePanel]) -> Any:  # od: base's panels, their rects maybe fitted
        return partial(
            _build_page_figure,
            od,
            layer_rank={id(n): layer[id(o)] for n, o in zip(od, base, strict=True)},
            free_placement=free_placement,
            w=w,
            h=h,
            rows=rows,
            cols=cols,
            st=st_page,
            f=f,
            label_format=label_format,
            label_pos=label_pos,
            row_gap=row_gap,
            col_gap=col_gap,
            link_x=link_x,
            link_y=link_y,
            align_labels=align_labels,
            resize_mode=resize_mode,
        )

    raw_build = make_raw(ordered)

    def build(*, seat: bool = True, **over: Any) -> Any:
        fig = raw_build(**over)
        fig.qz_band_plan = over.get("bands")  # what the band rule had to take away (text_fit notes)
        if shared_axes and not free_placement and (link_x or link_y):
            share_inner_axes(fig, rows, cols, link_x, link_y)
        if page_legend:
            add_page_legend(fig)
        if seat and not free_placement:  # each legend above its frame, by the grid's own layout
            seat_before_layout(fig, fig.draw_without_rendering)  # (every draw runs it)
        return fig

    rc = {
        **style_rc(st_page, page_ov),
        **fps.page_rc(st, text, f or 1.0, origin=f is not None),
        **page_ink_rc(background),
    }
    with render_scope(rc):
        if free_placement and any(p.rect_auto for p in ordered):
            ordered = fpt.fitted_panels(ordered, lambda od: make_raw(od)())
            raw_build = make_raw(ordered)
        if label_pos in ("nw", "ne") and not free_placement and not mixed:
            # the letters are judged before any legend is seated above (those keep clear of the
            # letters themselves), so the page that is kept is the only one seated
            fig = build(seat=False)
            with unseated_hidden(fig) as held:
                collide = letters_collide(fig)
            if collide:  # one common position for every letter: above the frames
                fig = build(label_pos="outside")
            elif held:  # laid out just now as with every legend inside: measured as it is
                seat_before_layout(fig, fig.draw_without_rendering, laid=True)
        else:
            fig = build()
        if stack:  # x on the bottom panel only, as the canvas stack draws it
            for ax in fig.axes:
                spec = ax.get_subplotspec()
                if spec is not None and spec.rowspan.stop < rows:
                    ax.tick_params(axis="x", which="both", labelbottom=False)
                    ax.set_xlabel("")
        # redraw when a gap is too small: a free page against its fixed rects, a mixed page with
        # its cells measured where the layout put them (figure_page_mixed)
        settle = fpm.settle_mixed_figure if mixed else fpb.settle_page_figure
        fig = settle(fig, build, ordered, w, h)
        if free_placement and any(p.rect_auto for p in ordered):  # text still on text: smaller
            fig = fpt.tighten_text(fig, ordered, build, fpb.BAND_FLOOR, fpb.BAND_STEP)

        def lay(od: list[Any]) -> Any:  # the page drawn anew with these frames
            nonlocal ordered, raw_build
            ordered, raw_build = od, make_raw(od)
            return settle(build(), build, od, w, h)

        flat, flat_ordered = fig, list(ordered)
        if free_placement and (roomier := room_for_titles(fig, ordered, st.font_size)):
            fig = lay(roomier)  # lower frames where a panel's title needs the room

        def finish(fig: Any) -> Any:  # all that follows the band rule: a rebuild runs it again
            if free_placement:  # its frames are fixed; the band rule has measured it untouched
                seat_before_layout(fig, None)
            if free_placement or (mixed and getattr(fig, "qz_page_axes", None)):
                held = getattr(fig, "qz_page_axes", None)  # a short panel's Y title: one
                if mixed:
                    fig.canvas.draw()  # the cells stand where the engine put them
                share_titles(fig, held[0], held[1]) if held else share_titles(fig, fig.axes)
            if f is not None:
                fpf.fit_page(fig)
            elif free_placement:  # an Origin page without its true size: the same legend fit
                fpf.fit_legends(fig)
            if free_placement:
                keep_notes_in_frame(fig)
            if f is not None:
                keep_notes_on_page(fig)  # fixed text on a small page: not cut (F-1212)
            fit_stat_labels(fig)  # a statistics panel's category names: smaller, never cut
            keep_y_titles_off_frames(fig)  # no Y title across another panel's frame
            settle_legends(fig)  # every seat is checked before the labels are placed
            clear_labels_of_titles(fig)  # a page label off every panel's axis titles
            clear_auto_labels(fig)  # the auto letter off every legend, tick number and title
            if free_placement:  # two panels' end numbers on one spot: the lower one's is left off
                fpt.hide_touching_ticks(fig)
                draw_panel_titles(fig, ordered, st.font_size, background)
            if free_placement or mixed:  # measured: no number or title on a neighbour's frame
                guard_page_labels(fig)
            return fig

        fig = finish(fig)
        lost = titles_lost(fig, ordered) if free_placement else []
        if lost and (lower := room_for_titles(flat, flat_ordered, st.font_size, lost)):
            kept = list(ordered)
            again = finish(lay(lower))
            if len(titles_lost(again, ordered)) < len(lost):
                fig = again
            else:
                ordered, raw_build = kept, make_raw(kept)
        if free_placement and f is None:  # text on text or off the page: smaller, never a move
            # (an Origin page keeps its text size fixed, owner 2026-12-15: it is only told, below)

            def redo(plan: Any) -> Any:
                return finish(build(bands=plan))

            fig = fpt.settle_text(fig, ordered, redo, fpb.BAND_FLOOR, fpb.BAND_STEP)
        if free_placement:  # text still on text or off the page: said, never hidden
            for note in fpt.page_text_notes(fig, ordered, label_format):
                note_figure_warning(note)
        elif mixed and (cells := getattr(fig, "qz_page_axes", None)):
            for note in title_note(fig, cells[0], [str(i + 1) for i in range(len(cells[0]))]):
                note_figure_warning(note)
        face: dict[str, Any] = {}
        if background:  # the page's colour behind the panels (their axes keep theirs)
            fig.patch.set_facecolor(background)
            face = {"facecolor": background}
            ink_page_labels(fig, background)
        as_paths = svg_text_as_paths
        return savefig_bytes(fig, fmt, dpi=resolved_dpi, svg_text_as_paths=as_paths, **face)

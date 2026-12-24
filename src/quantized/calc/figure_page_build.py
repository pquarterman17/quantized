"""The page figure builder (split out of ``calc.figure_page``): draws every panel of a page onto
one matplotlib figure, each at its grid cell or, when it carries a ``page_rect`` (a PINNED panel),
at that rectangle -- one page can hold both.

``free_placement`` is True only when EVERY panel is pinned (a free page: no grid, no layout
engine). A page with some pinned panels is MIXED: it keeps its gridspec and engine for the rest,
and the pinned panels stand where their rectangles say (``add_axes`` is outside both).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Any

from quantized.calc import figure_page_bands as fpb
from quantized.calc import figure_page_layout as fpl
from quantized.calc import figure_page_mixed as fpm
from quantized.calc import figure_page_polish as fpp
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_page_auto_labels import hold_auto_label
from quantized.calc.figure_page_facets import (
    begin_grid_cell_fallback,
    draw_facet_panel_cell,
    finish_grid_cell_fallback,
)
from quantized.calc.figure_page_panel import draw_panel
from quantized.calc.figure_page_panel_labels import _place_label, panel_label
from quantized.calc.figure_render import new_figure
from quantized.calc.figure_styles import FigureStyle

if TYPE_CHECKING:
    from quantized.calc.figure_page import PagePanel

__all__ = ["_build_page_figure"]


def _held_label(fig: Any, ax: Any, text: Any, letter: str = "") -> None:
    """Remember a drawn auto letter so the finished page can clear it of legends and numbers, and
    the panel's letter (inside or outside the frame) for a page legend that must name panels."""
    if letter:
        fig.__dict__.setdefault("_qz_panel_letters", {})[ax] = letter
    if text is not None:
        hold_auto_label(fig, ax, text)


def _build_page_figure(
    ordered: Sequence[PagePanel],
    *,
    free_placement: bool,
    w: float,
    h: float,
    rows: int,
    cols: int,
    st: FigureStyle,
    label_format: str,
    label_pos: str,
    row_gap: float | None = None,
    col_gap: float | None = None,
    link_x: bool = False,
    link_y: bool = False,
    align_labels: bool = False,
    resize_mode: str = "constrained",
    bands: fpb.BandPlan | None = None,
    f: float | None = None,
    layer_rank: Mapping[int, int] | None = None,
) -> Any:
    """Build (but do not save) the composed page figure, in
    ``ordered`` placement order. Split out of ``render_figure_page`` so a
    test can inspect ``ax.get_position()`` directly -- the free-placement
    y-flip is otherwise only observable via rendered image bytes. Must run
    inside the caller's ``render_scope(style_rc(st, {}))``. F3.5
    kwargs: see ``render_figure_page``'s doc -- free placement always
    ignores ``resize_mode``/gaps but still honors the links. A MIXED page (some panels carry a
    ``page_rect``, the others a cell) keeps the gridspec and engine for the cells."""
    engine, spacing = (
        (None, {}) if free_placement else fpl.layout_engine_kwargs(resize_mode, row_gap, col_gap)
    )
    fig = new_figure(figsize=(w, h), layout=engine)
    gs = None if free_placement else fig.add_gridspec(rows, cols, **spacing)
    # A faceted panel's sub-grid has its OWN internal x-sharing (see
    # calc.figure_page_facets) and the cell-frame axes standing in for it
    # here carries no data of its own -- share_targets' facet_mask keeps it
    # out of the link graph entirely, as both a source AND a target (V3, fix
    # round 2: anchoring unconditionally on index 0 regardless of facet
    # status was a placement-order bug -- see share_targets' own doc).
    facet_mask = [p.facets is not None or p.block is not None for p in ordered]  # no x/y link
    # The page-wide link is one group holding every panel; otherwise each panel's own group name
    # (``link_x`` / ``link_y`` on the panel) says which panels share that axis.
    gx = ["*" if link_x else p.link_x for p in ordered]
    gy = ["*" if link_y else p.link_y for p in ordered]
    share_x = fpl.group_share_targets(gx, facet_mask)
    share_y = fpl.group_share_targets(gy, facet_mask)
    # W1: a grid facet cell's SubFigure honours true cell geometry only under "constrained"; under
    # "tight"/"none" a throwaway axes stands in and one draw pass settles it after the loop.
    use_grid_subfigure = not free_placement and resize_mode == "constrained"
    deferred: list[tuple[Any, PagePanel, str]] = []
    axes: list[Any] = []
    for idx, p in enumerate(ordered):
        sx, sy = share_x[idx], share_y[idx]
        sharex = axes[sx] if sx is not None else None
        sharey = axes[sy] if sy is not None else None
        text = p.label if p.label is not None else panel_label(idx, label_format)
        pinned = p.page_rect is not None  # pinned: at its rect; the rest in their cells
        if p.facets is not None and not pinned and not use_grid_subfigure:
            assert gs is not None
            cell_spec = gs[p.row : p.row + p.row_span, p.col : p.col + p.col_span]
            throwaway = begin_grid_cell_fallback(fig, cell_spec)
            axes.append(throwaway)
            deferred.append((throwaway, p, safe_mathtext_label(text)))
            continue
        if p.facets is not None:
            if p.page_rect is not None:
                ax = draw_facet_panel_cell(fig, p, st, rect=p.page_rect)
            else:
                assert gs is not None
                cell_spec = gs[p.row : p.row + p.row_span, p.col : p.col + p.col_span]
                ax = draw_facet_panel_cell(fig, p, st, cell_spec=cell_spec)
        elif p.page_rect is not None:
            x, y, pw, ph = p.page_rect
            # y-flip: page_rect is top-left origin; matplotlib axes rects
            # are bottom-left origin.
            ax = fig.add_axes((x, 1 - y - ph, pw, ph), sharex=sharex, sharey=sharey)
            before = [q.page_rect for q in ordered[:idx] if q.page_rect]
            inset = fpl.rect_inside(p.page_rect, before)
            rank = layer_rank or {}
            mine = rank.get(id(p), 0)
            below = [  # earlier layers, but never one that is this panel's own inset
                q.page_rect
                for q in ordered
                if q.page_rect
                and rank.get(id(q), 0) < mine
                and not fpl.rect_inside(q.page_rect, [p.page_rect])
            ]
            over = inset or fpl.rect_overlaps(p.page_rect, below)
            if over:
                ax.set_zorder(2 + (mine + 1) / (len(ordered) + 1))  # later layers over earlier
            held = len(fig.axes)
            draw_panel(fig, ax, p, st, f, bands.scale if bands else 1.0)
            if not over and ax.get_legend() is not None:
                # A legend anchored near a frame's edge can run past it, over the next panel, whose
                # opaque face would hide the overflow (the screen draws every legend on top). An
                # earlier panel draws above a later one, so its overflow is never under the next.
                ax.set_zorder(1 + (len(ordered) - idx) / (len(ordered) + 1))
            for twin in fig.axes[held:]:  # its right axes go with it: its legend is drawn over all
                twin.set_zorder(ax.get_zorder())
            if inset:
                fpl.compact_inset_x_axis(ax)  # its ticks and title fit above the parent's axis
            if f is None:
                fpp.polish_page_axes(ax, p, bands, idx, w, h)
            else:  # Origin's sizes times the page scale (figure_page_scale)
                fpp.polish_page_axes(ax, p, bands, idx, w, h, origin_f=f, origin_base=st.font_size)
        else:
            assert gs is not None
            ax = fig.add_subplot(
                gs[p.row : p.row + p.row_span, p.col : p.col + p.col_span],
                sharex=sharex,
                sharey=sharey,
            )
            draw_panel(fig, ax, p, st, f)
            if bands is not None:  # a mixed page's cell: the page's band scale, as a pinned panel's
                fpm.scale_cell_axes(ax, bands, idx)
        axes.append(ax)
        _held_label(fig, ax, _place_label(ax, safe_mathtext_label(text), label_pos, st), text)
    mixed = any(p.page_rect is not None for p in ordered)
    framed = free_placement or fpm.bandable_mixed(ordered, mixed)
    fpb.remember_axes(fig, axes, ordered if framed else [])
    if deferred:
        # Every other page panel is now drawn -- ONE draw pass settles
        # "tight"'s whitespace-trimming solve (empirically confirmed
        # necessary: an early read is stale under "tight", though already
        # correct under "none" -- see module doc) before reading any
        # throwaway's final position.
        fig.canvas.draw()
        for throwaway, p, text in deferred:
            frame_ax = finish_grid_cell_fallback(fig, p, st, throwaway)
            _held_label(fig, frame_ax, _place_label(frame_ax, text, label_pos, st), text)
        if resize_mode == "tight":
            # Freeze positions: prevent tight_layout from re-running at the caller's final
            # savefig against a now-different axes set (the throwaway gone, the facet's real
            # sub-grid present but built from a plain, unmanaged GridSpec tight_layout has no
            # business touching) and silently perturbing everything again.
            fig.set_layout_engine(None)
    if align_labels:
        fig.align_labels()
    return fig

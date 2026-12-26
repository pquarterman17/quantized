"""One finished page: every panel drawn, laid out and cleared, on a page of a given size
(split out of ``calc.figure_page``, which validates the request and writes the file).

:func:`draw_page` is what a page looks like at ``w`` x ``h`` inches. The free-placement path calls
it through ``figure_page_plan``, which may ask for a wider page and draw it smaller.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass
from functools import partial
from typing import TYPE_CHECKING, Any

from quantized.calc import figure_page_bands as fpb
from quantized.calc import figure_page_fit as fpf
from quantized.calc import figure_page_mixed as fpm
from quantized.calc import figure_page_scale as fps
from quantized.calc import figure_page_text_fit as fpt
from quantized.calc.figure import style_rc
from quantized.calc.figure_layout_canvas import LayoutCanvas
from quantized.calc.figure_legend_seat import seat_before_layout, settle_legends, unseated_hidden
from quantized.calc.figure_note_frame import keep_notes_in_frame
from quantized.calc.figure_page_auto_labels import (
    clear_auto_labels,
    hold_best_legends,
    letters_collide,
)
from quantized.calc.figure_page_build import _build_page_figure
from quantized.calc.figure_page_edge_titles import titles_on_page
from quantized.calc.figure_page_ink import page_ink_rc
from quantized.calc.figure_page_insets import clear_inset_titles
from quantized.calc.figure_page_judge import axis_names
from quantized.calc.figure_page_label_guard import guard_page_labels
from quantized.calc.figure_page_labels import clear_labels_of_titles
from quantized.calc.figure_page_note_page import keep_notes_on_page
from quantized.calc.figure_page_panel_titles import (
    draw_panel_titles,
    room_for_titles,
    titles_lost,
)
from quantized.calc.figure_page_reduce import even_titles, prepare_reduced
from quantized.calc.figure_page_settle import settle_page_figure
from quantized.calc.figure_page_shared import SHARED_GAP, add_page_legend, share_inner_axes
from quantized.calc.figure_page_stat import fit_stat_labels
from quantized.calc.figure_page_title_clear import keep_y_titles_off_frames
from quantized.calc.figure_render import render_scope
from quantized.calc.figure_shared_title import share_titles
from quantized.calc.figure_styles import FigureStyle
from quantized.calc.figure_warnings import collect_figure_warnings

if TYPE_CHECKING:
    from quantized.calc.figure_page import PagePanel

__all__ = ["DrawnPage", "PageSpec", "draw_page", "hand_placed"]


@dataclass(frozen=True)
class PageSpec:
    """What a page draws, whatever its size (``render_figure_page``'s options, resolved)."""

    style: FigureStyle
    ranks: tuple[int, ...]  # each placed panel's layer: later layers paint above
    free_placement: bool
    mixed: bool
    rows: int
    cols: int
    scale: fps.PageScale | None
    label_format: str
    label_pos: str
    row_gap: float | None
    col_gap: float | None
    link_x: bool
    link_y: bool
    align_labels: bool
    resize_mode: str
    shared_axes: bool
    page_legend: bool
    stack: bool
    background: str | None
    settle: Callable[[Any], None] | None = None  # the last fits before a free page is written


@dataclass
class DrawnPage:
    """A finished page: the figure, the panels as placed on it, the rc settings it must be written
    under, and what its drawing had to say (``figure_warnings``)."""

    fig: Any
    ordered: list[Any]
    rc: Mapping[str, Any]
    warnings: Any
    names: Mapping[Any, tuple[str, int]]  # what every axis was given (figure_page_judge)
    done: bool = True  # False: ``stop`` ended it, the figure is only built
    fits_at: Callable[[], float | None] | None = None  # the width with room for all (plan_page)


def hand_placed(origin: bool, panels: Sequence[PagePanel]) -> bool:
    """Whether the user placed a panel of this free page by hand (``rect_auto`` False): its frames
    then stay exactly where they are. The frames of an ``origin`` page are Origin's."""
    return not origin and any(not p.rect_auto for p in panels)


def draw_page(
    spec: PageSpec,
    ordered: Sequence[PagePanel],
    w: float,
    h: float,
    *,
    reduce: float = 1.0,
    wrap: Collection[tuple[int, str]] = (),
    stop: Callable[[Any, Sequence[PagePanel]], bool] | None = None,
) -> DrawnPage:
    """``ordered`` (the panels in label order) drawn and finished on a ``w`` x ``h`` inch page.

    ``reduce`` under 1 lays the page out wider and marks the figure to be written smaller by that
    factor (``figure_reduced``), its titles in ``wrap`` on two lines. ``stop`` is asked about the
    page as first built, before anything is made to fit: True ends the drawing there."""
    st, scale = spec.style, spec.scale
    # a hair over: the pixel counts of the written page must not round down
    w, h = (w, h) if reduce == 1.0 else (w / reduce * (1 + 1e-9), h / reduce * (1 + 1e-9))
    f = scale.factor(w) if scale else None  # Origin's points -> this page's (figure_page_scale)
    st_page, page_ov = st, dict[str, Any]()
    text = next((p.origin_text for p in ordered if p.origin_text), None) if f is not None else None
    if f is not None:
        st_page, page_ov = fps.scaled_style(st, text, f)
    rc = {
        **style_rc(st_page, page_ov),
        **fps.page_rc(st, text, f or 1.0, origin=f is not None),
        **page_ink_rc(spec.background),
    }
    with collect_figure_warnings() as said, render_scope(rc):
        page = DrawnPage(None, list(ordered), rc, said, {})
        _draw(page, spec, w, h, st_page, f, reduce, wrap, stop)
    return page


def _draw(
    page: DrawnPage,
    spec: PageSpec,
    w: float,
    h: float,
    st_page: FigureStyle,
    f: float | None,
    reduce: float,
    wrap: Collection[tuple[int, str]],
    stop: Callable[[Any, Sequence[PagePanel]], bool] | None,
) -> None:
    ordered = page.ordered
    st, rows = spec.style, spec.rows
    free_placement, mixed = spec.free_placement, spec.mixed
    row_gap, col_gap = spec.row_gap, spec.col_gap
    if spec.shared_axes and not free_placement and spec.resize_mode != "tight":  # tighter gaps
        if spec.link_y and col_gap is None:
            col_gap = SHARED_GAP
        if spec.link_x and row_gap is None:
            row_gap = SHARED_GAP

    def make_raw(od: Sequence[PagePanel]) -> Any:  # od: the panels, their rects maybe fitted
        return partial(
            _build_page_figure,
            od,
            layer_rank={id(n): k for n, k in zip(od, spec.ranks, strict=True)},
            free_placement=free_placement,
            w=w,
            h=h,
            rows=rows,
            cols=spec.cols,
            st=st_page,
            f=f,
            label_format=spec.label_format,
            label_pos=spec.label_pos,
            row_gap=row_gap,
            col_gap=col_gap,
            link_x=spec.link_x,
            link_y=spec.link_y,
            align_labels=spec.align_labels,
            resize_mode=spec.resize_mode,
        )

    raw_build = make_raw(ordered)

    def build(*, seat: bool = True, **over: Any) -> Any:
        fig = raw_build(**over)
        fig.qz_panel_page = True  # figure_title_typed: a title may take a third of its panel
        fig.qz_by_hand = free_placement and hand_placed(f is not None, ordered)
        if free_placement:
            LayoutCanvas(fig)  # drawn many times to be measured: no need to paint its marks
        if reduce < 1.0:
            fig.qz_reduced = reduce
            prepare_reduced(fig, reduce, wrap)
        fig.qz_band_plan = over.get("bands")  # what the band rule had to take away (text_fit notes)
        if spec.shared_axes and not free_placement and (spec.link_x or spec.link_y):
            share_inner_axes(fig, rows, spec.cols, spec.link_x, spec.link_y)
        if spec.page_legend:
            add_page_legend(fig)
        if seat and not free_placement:  # each legend above its frame, by the grid's own layout
            seat_before_layout(fig, fig.draw_without_rendering)  # (every draw runs it)
        return fig

    def unpainted(od: Sequence[PagePanel]) -> Any:  # drawn only to be measured
        fig = make_raw(od)()
        LayoutCanvas(fig)
        return fig

    if free_placement and any(p.rect_auto for p in ordered):
        ordered = fpt.fitted_panels(ordered, unpainted)
        raw_build = make_raw(ordered)
    if spec.label_pos in ("nw", "ne") and not free_placement and not mixed:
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
    if spec.stack:  # x on the bottom panel only, as the canvas stack draws it
        for ax in fig.axes:
            cell = ax.get_subplotspec()
            if cell is not None and cell.rowspan.stop < rows:
                ax.tick_params(axis="x", which="both", labelbottom=False)
                ax.set_xlabel("")
    if free_placement:
        page.fig, page.ordered, page.names = fig, ordered, axis_names(fig)
        if stop is not None and stop(fig, ordered):
            page.done = False
            return
    # redraw when a gap is too small: a free page against its fixed rects, a mixed page with
    # its cells measured where the layout put them (figure_page_mixed)
    settle = fpm.settle_mixed_figure if mixed else settle_page_figure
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
        clear_inset_titles(fig)  # on a page drawn smaller: no inset title on its panel's numbers
        even_titles(fig)  # there too: no axis title much larger than the others
        settle_legends(fig)  # every seat is checked before the labels are placed
        clear_labels_of_titles(fig)  # a page label off every panel's axis titles
        clear_auto_labels(fig)  # the auto letter off every legend, tick number and title
        if free_placement:  # two panels' end numbers on one spot: the lower one's is left off
            fpt.hide_touching_ticks(fig)
            draw_panel_titles(fig, ordered, st.font_size, spec.background)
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
    if free_placement and f is None and reduce == 1.0:
        # text on text or off the page: smaller, never a move (a reduced page has its size; an
        # Origin page keeps its text size fixed, owner 2026-12-15: it is only told, below)

        def redo(plan: Any) -> Any:
            return finish(build(bands=plan))

        fig = fpt.settle_text(fig, ordered, redo, fpb.BAND_FLOOR, fpb.BAND_STEP)
    if free_placement and spec.settle is not None:  # judged and written as it stands now
        spec.settle(fig)
        fpf.settle_long_titles(fig)
        hold_best_legends(fig, clear_auto_labels(fig))  # the last fit may have moved a legend
        titles_on_page(fig)
        fig._qz_settled = True
    page.fig, page.ordered = fig, ordered

"""Legend row order under a waterfall -- the export half of the screen rule.

A waterfall lifts series ``i`` by ``i`` steps, so the LAST staggered series is
the TOP trace. The screen legend lists the top trace first
(``frontend/src/lib/waterfallOffset.ts``'s ``waterfallLegendOrder``, figures
audit #19); matplotlib lists handles in draw order, which put the bottom
curve's name at the top of the exported legend while the screen showed the
reverse. This module is the one place the export applies the same order:

* :func:`waterfall_legend_rows` reads the request's RESOLVED offsets (the same
  list ``calc.plotting.apply_waterfall_offsets`` applies) and answers how many
  leading series are staggered -- everything up to the last series that is
  actually lifted. Series after it (the fit / baseline / peak overlay columns
  the client pads with a zero offset) keep their place, as their rows do on
  screen.
* :func:`with_waterfall_legend` records that count in the override bag under
  :data:`LEGEND_TOP_FIRST`, so it reaches every renderer that already receives
  the bag (single axes, secondary axis, broken axis, page panel) without a new
  argument on each.
* :func:`tag_series_slots` marks each drawn series artist with its display
  slot, and :func:`draw_legend` builds the legend with the staggered slots in
  reverse. Slots, not handle positions: a series with an empty label has no
  legend row, so counting handles would reverse the wrong rows.

With no stagger the bag is returned untouched and :func:`draw_legend` makes
the exact ``ax.legend`` call the renderers made before, so an ordinary export
is byte-identical.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_bar_look import AREA_SWATCH_ATTR, area_swatch
from quantized.calc.figure_legend_above import is_above, row_major
from quantized.calc.figure_legend_hand import HandAnchor, screen_box, screen_layout
from quantized.calc.figure_legend_look import legend_look, look_kwargs, select_rows
from quantized.calc.figure_legend_marker_room import fit_kwargs
from quantized.calc.figure_legend_more import draw_more_legends
from quantized.calc.figure_legend_name import keep_name, legend_name, name_kept
from quantized.calc.figure_legend_placed import fit_placed, seat_by_place, sides
from quantized.calc.figure_legend_screen import ON_THE_CIRCLE, facing, side_of
from quantized.calc.figure_legend_swatch import swatch_kwargs
from quantized.calc.figure_stick_swatch import STICK_ATTR, stick_swatch
from quantized.calc.figure_symbol_look import LOOK_ATTR, look_swatch
from quantized.calc.figure_text_symbols import TEXT_SWATCH_ATTR, text_swatch
from quantized.heavy_import import heavy_imports

__all__ = [
    "LEGEND_TOP_FIRST",
    "LEGEND_TOP_RANK",
    "draw_legend",
    "preset_legend_kwargs",
    "tag_series_slots",
    "top_first_order",
    "waterfall_legend_rows",
    "with_waterfall_legend",
]

# Override-bag key: the number of leading series whose legend rows run top
# trace first. Internal -- written by ``with_waterfall_legend`` only.
LEGEND_TOP_FIRST = "legend_top_first"

# Override-bag key: each series' offset, written only when the offsets do not rise with the series
# (the cross sections of one measurement share an offset), so the rows can be ordered by height.
LEGEND_TOP_RANK = "legend_top_rank"

_SLOT_ATTR = "_qz_legend_slot"


def waterfall_legend_rows(offsets: Sequence[float | None] | None, count: int | None = None) -> int:
    """How many leading series a waterfall staggers: one past the last finite,
    non-zero offset. ``0`` when nothing is lifted (no offsets, all zero, or
    only non-finite entries -- which ``apply_waterfall_offsets`` skips too).
    With ``count`` (the series the request draws) every one of them counts once
    any is lifted: the cross sections of the first measurement are not lifted,
    and a later curve can belong to it."""
    last = -1
    for i, raw in enumerate(offsets or ()):
        if raw is None:
            continue
        dy = float(raw)
        if dy != 0.0 and math.isfinite(dy):
            last = i
    if count is not None and last >= 0:
        return min(count, len(offsets or ()))
    return last + 1


def _lift(raw: float | None) -> float:
    return float(raw) if raw is not None and math.isfinite(float(raw)) else 0.0


def with_waterfall_legend(
    overrides: dict[str, Any] | None,
    offsets: Sequence[float | None] | None,
    count: int | None = None,
) -> dict[str, Any] | None:
    """``overrides`` with the waterfall legend order recorded, or ``overrides``
    itself (same object, ``None`` included) when nothing is staggered. The
    offsets ride along when series share one (the cross sections of one
    measurement), so the rows are ordered by height rather than by index."""
    rows = waterfall_legend_rows(offsets, count)
    if rows < 2:
        return overrides
    lifts = [_lift(raw) for raw in (offsets or ())[:rows]]
    rising = all(a < b for a, b in zip(lifts, lifts[1:], strict=False))
    out = {**(overrides or {}), LEGEND_TOP_FIRST: rows}
    return out if rising else {**out, LEGEND_TOP_RANK: lifts}


def preset_legend_kwargs(st: Any) -> dict[str, Any]:
    """The preset's own legend (no ``legend`` override): its frame, font size
    and location -- every preset's location is a matplotlib location string."""
    return {"frameon": st.legend_box, "fontsize": st.legend_font_size, "loc": st.legend_location}


def tag_series_slots(artists: Sequence[Any], slots: Sequence[int] | None = None) -> None:
    """Mark each series artist with its display slot (its index in the
    request's series list). ``slots`` overrides the default ``0..n-1`` for a
    renderer that draws a subset of the series on one axes (secondary axis)."""
    for i, artist in enumerate(artists):
        setattr(artist, _SLOT_ATTR, slots[i] if slots is not None else i)
        keep_name(artist)


def top_first_order(
    slots: Sequence[int | None], rows: int, rank: Sequence[float] | None = None
) -> list[int]:
    """The handle permutation that lists the staggered series (slot < ``rows``)
    top trace first: their positions keep the same set of places, filled in
    descending slot order (descending ``rank[slot]``, their offset, when the bag
    carries one; series of one measurement tie and keep their order). Every
    other handle keeps its place."""
    order = list(range(len(slots)))
    staggered = [k for k, slot in enumerate(slots) if slot is not None and slot < rows]

    def height(k: int) -> float:
        slot = slots[k] or 0
        return rank[slot] if rank is not None and slot < len(rank) else slot

    by_top = sorted(staggered, key=lambda k: -height(k))
    for place, source in zip(staggered, by_top, strict=True):
        order[place] = source
    return order


def _own_swatch(handle: Any) -> bool:
    """A text symbol (item 24) or an area with a look (wave 50): not the line matplotlib lists."""
    return (
        bool(getattr(handle, TEXT_SWATCH_ATTR, None))
        or getattr(handle, STICK_ATTR, None) is not None
        or bool(getattr(handle, LOOK_ATTR, None))
        or getattr(handle, AREA_SWATCH_ATTR, None) is not None
    )


def _is_bar(handle: Any) -> bool:
    return hasattr(handle, "patches")  # a BarContainer (the lines and collections have none)


def draw_legend(
    ax: Any, ov: Mapping[str, Any], kw: Mapping[str, Any], handles: Sequence[Any] | None = None
) -> Any:
    """The first legend (:func:`_draw_first`), then each legend after it (``legend.more``)."""
    hand = kw.get("bbox_to_anchor")
    by_hand = isinstance(hand, HandAnchor)
    cols, width = screen_layout(ov.get("legend") or {}) if by_hand else (None, None)
    own = ov
    if cols:  # the box starts in the columns it had on screen, whatever its look asks for
        look = {**legend_look(ov), "columns": cols, "one_row": None}
        own = {**ov, "text_fonts": {**(ov.get("text_fonts") or {}), "legend": look}}
    first = _draw_first(ax, own, kw, handles)
    if first is not None and isinstance(hand, HandAnchor):
        box, polar = screen_box(ov.get("legend") or {}, hand.place), ax.name == "polar"
        place, reach = facing(box) if box and polar else (hand.place, 0.0)
        if reach < ON_THE_CIRCLE:  # put on the marks: it hangs as on any other plot
            place, reach = hand.place, 0.0
        seat_by_place(first, place, hand=True)
        first._qz_width, first._qz_hung = width, hand.place
        first._qz_box = None if width is None else (width, box[3] if box else 0.0)
        first._qz_reach, first._qz_over = reach, not any(sides(place))
        first._qz_side = side_of(box) if box and polar else None
        first._qz_try = width is not None or bool(box and polar)
    if first is not None:  # placed by the app, not the user: a table may move it
        auto = kw.get("loc") == "best" and kw.get("bbox_to_anchor") is None
        first._qz_app_placed = auto
    more = legend_look(ov).get("more")
    if more:
        found: list[Any] = (
            list(handles) if handles is not None else list(ax.get_legend_handles_labels()[0])
        )
        every = [area_swatch(text_swatch(stick_swatch(h))) for h in found]
        draw_more_legends(
            ax,
            every,
            [getattr(h, _SLOT_ATTR, None) for h in every],
            more,
            legend_look(ov),
            kw,
        )
    return first


def _legend(ax: Any, found: Sequence[Any], **kw: Any) -> Any:
    """``ax.legend(**kw)`` for the labelled artists ``found``; ``None`` when there is nothing to
    list and no title (matplotlib would draw an empty little box), as on the canvas."""
    if found:
        return ax.legend(**kw)
    return ax.legend(handles=[], **kw) if kw.get("title") else None


def _draw_first(
    ax: Any, ov: Mapping[str, Any], kw: Mapping[str, Any], handles: Sequence[Any] | None = None
) -> Any:
    """``ax.legend`` for ``kw``, with the waterfall's top-first row order when
    the bag carries one. ``handles`` is the explicit handle list of a renderer
    that assembles its own (secondary axis, broken axis); ``None`` takes the
    axes' labelled artists, as a bare ``ax.legend(**kw)`` does.

    The legend's own look (``calc.figure_legend_look``) adds the keys matplotlib takes only at
    construction (columns, swatch, row gap) and the user's row list. When lines, areas and bars
    are MIXED the rows follow the drawing order (matplotlib lists lines first, bars last); a
    figure with one kind of artist makes the call it always made."""
    rows = int(ov.get(LEGEND_TOP_FIRST) or 0)
    look = legend_look(ov)
    chosen = look.get("rows")
    skip = set(look.get("hide") or ())
    host = getattr(ax, "real", ax)
    explicit = handles is not None
    found: list[Any] = (
        list(handles) if handles is not None else list(ax.get_legend_handles_labels()[0])
    )
    above = is_above(ov.get("legend"))
    by_row = bool(look.get("by_row"))  # an imported layout: rows as Origin reads them
    swatched = any(_own_swatch(h) for h in (found if explicit else getattr(host, "lines", ())))
    mixed = any(_is_bar(h) for h in found) and not all(_is_bar(h) for h in found)
    kept = any(name_kept(h) for h in found)  # a name matplotlib would drop: names handed over
    special = explicit or swatched or rows >= 2 or chosen is not None or mixed or skip or kept
    if not (special or by_row):
        merged = {**kw, **look_kwargs(look, len(found))}
        drawn = _legend(
            ax, found, **{**merged, **fit_kwargs(found, merged), **swatch_kwargs(found)}
        )
        return _marked(drawn, above=above, by_row=False)
    listed = (
        [area_swatch(look_swatch(text_swatch(stick_swatch(h)))) for h in found]
        if swatched
        else found
    )
    if not listed and (swatched or not explicit):
        return _legend(ax, listed, **kw)
    slots = [getattr(h, _SLOT_ATTR, None) for h in listed]
    if chosen is not None:
        listed = [listed[k] for k in select_rows(listed, slots, chosen)]
    elif mixed:
        by_slot = sorted(range(len(listed)), key=lambda k: (slots[k] is None, slots[k] or 0, k))
        listed = [listed[k] for k in by_slot]
    elif rows >= 2:
        listed = [listed[i] for i in top_first_order(slots, rows, ov.get(LEGEND_TOP_RANK))]
    if skip:
        listed = [h for h in listed if getattr(h, _SLOT_ATTR, None) not in skip]
        if not listed and not kw.get("title"):
            return None  # every row is left out: no box, as on the canvas
    merged = {**kw, **look_kwargs(look, len(listed))}
    if by_row:
        listed = row_major(listed, int(merged.get("ncols", 1)))
    drawn = ax.legend(
        listed,
        [legend_name(h) for h in listed],
        **{**merged, **fit_kwargs(listed, merged), **swatch_kwargs(listed)},
    )
    return _marked(drawn, above=above, by_row=by_row, legend=ov.get("legend") or {})


def _marked(
    drawn: Any, *, above: bool, by_row: bool, legend: Mapping[str, Any] | None = None
) -> Any:
    """What an imported layout needs of a ``drawn`` legend: a row-by-row one is marked so a refit
    keeps the order. One above its frame is seated later (``figure_legend_seat``); a row of columns
    anywhere else on the plot stands by the rule of every placed legend, so it covers no number
    and squeezes no plot. ``legend``: the override that placed it."""
    if drawn is None or not (above or by_row):
        return drawn
    drawn._qz_by_row = by_row
    if above:
        with heavy_imports("quantized.calc.figure_legend_seat"):  # matplotlib: not at startup
            from quantized.calc.figure_legend_seat import mark_above
        mark_above(drawn)
        return drawn
    loc, anchor = (legend or {}).get("loc"), (legend or {}).get("anchor") or (0.0, 0.0)
    if loc == "axes":
        seat_by_place(drawn, (float(anchor[0]), float(anchor[1]), 0.0, 0.0))
    elif loc == "custom":  # a drag in the Figure Builder: the box's centre on the page, y up
        seat_by_place(drawn, (float(anchor[0]), 1.0 - float(anchor[1]), 0.5, 0.5), paged=True)
    elif drawn._bbox_to_anchor is None:  # in a corner: only kept to its frame
        seat_by_place(drawn, None)
        fit_placed(drawn)
    return drawn  # beside or over the plot ("outside right", "outside top", auto): the layout's

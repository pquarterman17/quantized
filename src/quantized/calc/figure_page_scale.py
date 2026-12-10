"""Origin's sizes on an exported page: every size from the page is its points times ``f``.

A figure imported from an Origin project carries sizes in POINTS OF ITS OWN PAGE: a marker of 7 pt,
a line of 1.5 pt, a note of 18 pt, on a page that is 11.4 inches wide (its width over its
resolution, ``opju_page_record``). Drawn at those numbers as points of an export of another size,
the marks are too large on a small export and the titles run off a large one. The page the author
published is reproduced at ANY size by one rule::

    f = ref_frac * width_in / ref_width_in

``ref_width_in`` is the width in inches, on Origin's page, of the extent the export reproduces (the
whole page for "Export page", the frames' bounding box for "Export figure") and ``ref_frac`` is that
extent's share of the export's width (1 for the whole page). Every size that is Origin's is then
multiplied by ``f`` HERE and nowhere else: the frontend sends Origin's own numbers.

What is Origin's and what is not. A series style names the keys that are Origin's
(``origin_sized``: the frontend lists a field only while it still equals the imported value, so a
size the user set afterwards is the user's and is drawn as typed). An annotation or a shape marks
its size the same way (``origin_pt``). The text sizes of a panel (``origin_text``) are the font
sizes of its axis titles, legend and tick numbers, in points of the page, decoded from the records
(the tick size is F-871; a layer where it did not decode takes the axis title's times
``TICK_RATIO``). Frame, tick, symbol-edge and grid widths and lengths have no decoded size either:
they keep the preset's
proportion to the tick-label text, so they follow it.

The band scale of a framed page (``figure_page_bands``) stays in force for TEXT only: Origin's face
(Times, Arial) is narrower than ours (DejaVu), so a tick label and a title that fit Origin's gap can
overprint here, and then the texts of the page shrink together by the least scale at which they
do not (never under the band floor; then tick labels and titles drop, as on every framed page).
Markers are exempt: their size is Origin's, not a function of the frame's size.
A title or a legend too long for its room is fitted by ``figure_page_fit``.

Nothing here changes a figure that does not come from Origin: without ``origin_page`` the page is
drawn as it always was.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

from quantized.calc.figure_shapes import ARROW_HEAD_PT
from quantized.calc.figure_styles import FigureStyle

__all__ = [
    "ORIGIN_SIZED_ATTR",
    "SMALL_TEXT_PT",
    "TICK_RATIO",
    "LEGEND_ROW_GAP",
    "PageScale",
    "page_rc",
    "panel_overrides",
    "parse_page_scale",
    "scale_box_layout",
    "scale_styles",
    "scaled_style",
    "tick_pt",
    "tick_y_pt",
]

#: The tick labels' size over the axis title's, for a layer whose own tick size did not decode (a
#: decoded one, ``text["tick"]``, always wins: F-871). The median over the 1,262 corpus layers that
#: state both is 0.9 (28 / 36 on the Raman, XRD and UV-Vis pages, 18 / 22 on most others).
TICK_RATIO = 0.9
#: The gap between an Origin legend's rows, in ems of the legend's text: Origin's rows sit 1.2 ems
#: apart (measured on XRD Graph2's saved preview: 10 px pitch over 8.4 px text, F-882) and
#: matplotlib's row is the text's height (1.12 ems in the export face) plus this gap: its default
#: 0.5 drew them 1.35 times apart.
LEGEND_ROW_GAP = 0.1
#: Below this text is hard to read; the dialog says so, nothing is enlarged silently.
SMALL_TEXT_PT = 5.0
_MAX_REF_IN = 1000.0
_SERIES_KEYS = {"width": "width", "marker_size": "marker_size"}  # origin_sized name -> style key
_PADS = {"axes.labelpad": 4.0, "xtick.major.pad": 3.5, "ytick.major.pad": 3.5}  # matplotlib's
#: Set on a drawn artist whose size is already Origin's times ``f``: the panel's glyph shrink
#: (``figure_page_stat.scale_glyphs``) leaves it alone: the size is scaled ONCE, by ``f`` (F-887).
ORIGIN_SIZED_ATTR = "_qz_origin_sized"
_BOX_WIDTHS = ("edge_width", "median_width", "whisker_width", "cap_width")
_BOX_MARKS = ("outliers", "mean", "median_mark")
_TEXT_KEYS = ("x_title", "y_title", "y2_title", "legend", "tick", "tick_y", "tick_y2")


@dataclass(frozen=True)
class PageScale:
    """The reference extent of the export (module docstring)."""

    ref_width_in: float
    ref_frac: float = 1.0

    def factor(self, width_in: float) -> float:
        """``f`` for an export ``width_in`` inches wide."""
        return self.ref_frac * width_in / self.ref_width_in


def parse_page_scale(spec: Mapping[str, Any] | None) -> PageScale | None:
    """The scale a request names, or ``None`` for none. A malformed one is a ``ValueError``."""
    if spec is None:
        return None
    try:
        ref, frac = float(spec["ref_width_in"]), float(spec.get("ref_frac", 1.0))
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("origin_page needs a numeric ref_width_in") from exc
    ok = math.isfinite(ref) and 0 < ref <= _MAX_REF_IN and math.isfinite(frac) and 0 < frac <= 1
    if not ok:
        raise ValueError("origin_page: ref_width_in must be in (0, 1000] and ref_frac in (0, 1]")
    return PageScale(ref, frac)


def _text(text: Mapping[str, float] | None) -> dict[str, float]:
    out: dict[str, float] = {}
    for key in _TEXT_KEYS:
        v = (text or {}).get(key)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0:
            out[key] = float(v)
    return out


def tick_pt(text: Mapping[str, float] | None) -> float | None:
    """The tick labels' size on Origin's page: a decoded one, else the axis title's times
    ``TICK_RATIO``; ``None`` when the page decoded no text size at all."""
    t = _text(text)
    if "tick" in t:
        return t["tick"]
    title = t.get("x_title") or t.get("y_title") or t.get("y2_title")
    return title * TICK_RATIO if title else None


def tick_y_pt(text: Mapping[str, float] | None) -> tuple[float | None, float | None]:
    """``(left, right)`` Y tick-label sizes on Origin's page (F-881): each a decoded one, else the
    one before it (``tick_y2`` falls back to ``tick_y``, then to ``tick_pt``)."""
    t = _text(text)
    left = t.get("tick_y", tick_pt(text))
    return left, t.get("tick_y2", left)


def scaled_style(
    st: FigureStyle, text: Mapping[str, float] | None, f: float
) -> tuple[FigureStyle, dict[str, Any]]:
    """``st`` with Origin's text sizes times ``f``, and the page-wide ``style_rc`` overrides.

    The reference is the first panel's text: panels of one page share a font in practice, and a
    panel that differs is set on its own axes (:func:`panel_overrides`, :func:`apply_ticks`).
    Without a decoded size the style is unchanged."""
    tick = tick_pt(text)
    if tick is None:
        return st, {}
    t = _text(text)
    size = tick * f
    k = size / st.font_size
    legend = t["legend"] * f if "legend" in t else st.legend_font_size * k
    scaled = replace(
        st,
        font_size=size,
        title_font_size=st.title_font_size * k,
        legend_font_size=legend,
        line_width=st.line_width * k,
        line_width_thin=st.line_width_thin * k,
        marker_size=st.marker_size * k,
    )
    label = (t.get("x_title") or t.get("y_title") or tick) * f
    return scaled, {"label_size": label, "tick_size": size}


def page_rc(
    st: FigureStyle, scaled: FigureStyle, f: float = 1.0, origin: bool = False
) -> dict[str, Any]:
    """The rc widths and lengths that keep their preset proportion to the tick-label text, and the
    distances of titles and tick labels times the page's scale ``f``: with fixed ones a small
    export pushed the y title off the page. ``origin`` (the page is an Origin page) also sets the
    legend's row gap to Origin's line pitch, ``LEGEND_ROW_GAP``."""
    k = scaled.font_size / st.font_size
    pads = {} if abs(f - 1.0) < 1e-9 else {key: v * f for key, v in _PADS.items()}
    if origin:
        pads = {**pads, "legend.labelspacing": LEGEND_ROW_GAP}
    if abs(k - 1.0) < 1e-9:
        return pads
    base = {
        "axes.linewidth": 0.8,
        "xtick.major.width": 0.8,
        "ytick.major.width": 0.8,
        "xtick.minor.width": 0.6,
        "ytick.minor.width": 0.6,
        "xtick.major.size": 3.5,
        "ytick.major.size": 3.5,
        "xtick.minor.size": 2.0,
        "ytick.minor.size": 2.0,
        "lines.markeredgewidth": 1.0,
        "grid.linewidth": 0.8,
    }
    return {**{key: v * k for key, v in base.items()}, **pads}


def scale_styles(
    styles: Sequence[Mapping[str, Any] | None] | None, f: float
) -> list[Mapping[str, Any] | None] | None:
    """The series styles with each field the style lists in ``origin_sized`` times ``f`` (and the
    list itself removed). A field not listed is the user's and is left as typed."""
    if styles is None:
        return None
    out: list[Mapping[str, Any] | None] = []
    for spec in styles:
        sized = spec.get("origin_sized") if spec else None
        if not spec or not sized:
            out.append(spec)
            continue
        new = {k: v for k, v in spec.items() if k != "origin_sized"}
        for name in sized:
            key = _SERIES_KEYS.get(name)
            v = new.get(key) if key else None
            if key and isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
                new[key] = float(v) * f
        out.append(new)
    return out


def _scaled_look(look: Mapping[str, Any], f: float) -> dict[str, Any]:
    new = dict(look)  # ``origin_sized`` stays: it now says "already scaled" (artists are tagged)
    sized = set(look.get("origin_sized") or ())
    for key in _BOX_WIDTHS:
        v = new.get(key)
        if key in sized and isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
            new[key] = float(v) * f
    # a whisker dash is never scaled: the wire does not say whether it is a width-relative kind or a
    # list the user typed, and a typed list is drawn as typed
    for key in _BOX_MARKS:
        if isinstance(new.get(key), Mapping):
            new[key] = _scaled_mark(new[key], f)
    if new.get("percentiles"):
        new["percentiles"] = [_scaled_mark(m, f) for m in new["percentiles"]]
    return new


def _scaled_mark(mark: Mapping[str, Any], f: float) -> dict[str, Any]:
    out = dict(mark)
    v = out.get("size")
    if mark.get("origin_pt") and isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
        out["size"] = float(v) * f
    return out


def scale_box_layout(layout: Mapping[str, Any] | None, f: float | None) -> Mapping[str, Any] | None:
    """A statistics panel's ``box_layout`` with the box looks' sizes that are Origin's (F-887)
    times ``f``: the line widths a look lists in ``origin_sized`` and the symbols marked
    ``origin_pt`` (the frontend lists one only while it still equals the imported value, so a width
    the user typed is drawn as typed). The page scale's one place for boxes. ``f`` ``None`` (not an
    Origin page) leaves the layout as it is."""
    if f is None or not layout or not layout.get("looks"):
        return layout
    looks = [_scaled_look(look, f) if look else look for look in layout["looks"]]
    return {**layout, "looks": looks}


def _scaled_items(items: Any, f: float, key: str) -> list[dict[str, Any]] | None:
    if not isinstance(items, (list, tuple)):
        return None
    out: list[dict[str, Any]] = []
    for item in items:
        if isinstance(item, Mapping) and item.get("origin_pt"):
            new = {k: v for k, v in item.items() if k != "origin_pt"}
            v = new.get(key)
            if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
                new[key] = float(v) * f
            if key == "width":
                new["head_pt"] = ARROW_HEAD_PT * f  # an arrow's head follows the page too
            out.append(new)
        else:
            out.append(dict(item) if isinstance(item, Mapping) else item)
    return out


def panel_overrides(
    ov: Mapping[str, Any], text: Mapping[str, float] | None, f: float
) -> dict[str, Any]:
    """The panel's overrides with Origin's sizes times ``f``: the axis titles' and the legend's
    font size (a size the user already set stays), every annotation and shape marked
    ``origin_pt`` (its ``size`` / ``width``)."""
    out = dict(ov)
    t = _text(text)
    titles = {ax: dict(v) for ax, v in (out.get("axis_titles") or {}).items()}
    for ax, key in (("x", "x_title"), ("y", "y_title"), ("y2", "y2_title")):
        if key in t:
            titles.setdefault(ax, {}).setdefault("size", t[key] * f)
    if titles:
        out["axis_titles"] = titles
    if "legend" in t:
        fonts = {part: dict(v) for part, v in (out.get("text_fonts") or {}).items()}
        fonts.setdefault("legend", {}).setdefault("size", t["legend"] * f)
        out["text_fonts"] = fonts
    notes = _scaled_items(out.get("annotations"), f, "size")
    if notes is not None:
        out["annotations"] = notes
    shapes = _scaled_items(out.get("shapes"), f, "width")
    if shapes is not None:
        out["shapes"] = shapes
    return out


def apply_ticks(fig: Any, ax: Any, text: Mapping[str, float] | None, f: float) -> None:
    """Set the tick-label sizes of ``ax`` (and of a twin sharing its box) to Origin's times ``f``:
    the X numbers at the bottom size, the Y numbers at the left one, a twin's Y at the right one."""
    tick = tick_pt(text)
    if tick is None:
        return
    left, right = tick_y_pt(text)
    ax.tick_params(axis="x", which="both", labelsize=tick * f)
    ax.tick_params(axis="y", which="both", labelsize=(left or tick) * f)
    box = ax.get_position().bounds
    for other in fig.axes:
        if other is not ax and other.get_position().bounds == box:
            other.tick_params(axis="x", which="both", labelsize=tick * f)
            other.tick_params(axis="y", which="both", labelsize=(right or tick) * f)

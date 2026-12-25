"""A single figure that is an Origin page: every size that is Origin's is its points times ``f``.

The multi-panel export of such a page (``figure_page``) scales by ``figure_page_scale``; this is the
same rule for the single-figure route (``calc.figure``), in ONE place: a one-panel page exports at
the sizes the author published, at any export size. The frontend sends Origin's own numbers
(``origin_page``: the page's true width in inches, the decoded text sizes) and says which series
sizes are still Origin's (``origin_sized``) and which notes and shapes are (``origin_pt``); nothing
is scaled twice and nothing is scaled here that the user typed.

``f = width_in / page_width_in``: the exported width over the page's true width. The figure is
reproduced whole (``ref_frac`` 1), so the page's marker, line and letter sizes keep their share of
the page whatever size is chosen.

What the user typed wins. A typography override in the request (``font_size``, ``tick_size``,
``label_size``, ``title_size``, ``legend_size``) is the user's: all text is then drawn as typed,
and only the marks, lines and notes follow the page. A request
without ``origin_page`` does not reach this module: ``figure.py`` draws it exactly as before.

One layer of a page of several, drawn on its own (``alone``, F-1650), is not the page: the screen
shows it filling the window at the app's sizes, so the export does the same. ``f`` is 1 at every
width (Origin's numbers as the screen draws them), no frame is placed (the figure's own layout
fills it) and the text keeps its fixed sizes. The whole page keeps the page rule above.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

from quantized.calc import figure_page_fit as fpf
from quantized.calc import figure_page_scale as fps
from quantized.calc.figure_legend_seat import unmeasured
from quantized.calc.figure_styles import FigureStyle

__all__ = ["OriginFigure", "Prepared", "finish_origin", "parse_origin_figure", "prepare"]

#: The overrides that are the user's typography: a text they cover is not Origin's.
_USER_TEXT = ("font_size", "tick_size", "label_size", "title_size", "legend_size")


@dataclass(frozen=True)
class OriginFigure:
    """What ``prepare`` returns: the scaled inputs of one single-figure render."""

    scale: fps.PageScale
    text: Mapping[str, float]
    #: the layer's frame as fractions of the page: (left, top, right, bottom); None = not decoded
    frame: tuple[float, float, float, float] | None = None
    #: one layer of a page of several, drawn on its own: ``f`` is 1 and no frame is placed
    alone: bool = False

    def factor(self, width_in: float) -> float:
        """``f`` for a figure ``width_in`` wide: the page's, or 1 for a layer drawn alone."""
        return 1.0 if self.alone else self.scale.factor(width_in)


@dataclass(frozen=True)
class Prepared:
    """The render's inputs with Origin's sizes times ``f`` (``OriginFigure.prepare``)."""

    f: float
    #: the tick size the text is anchored to (a typed ``font_size``, else the preset's)
    base: float
    st: FigureStyle
    ov: dict[str, Any]
    styles: list[Mapping[str, Any] | None] | None
    rc: dict[str, Any]
    #: True when the tick labels follow the page (the user typed none)
    ticks: bool


def parse_origin_figure(spec: Mapping[str, Any] | None) -> OriginFigure | None:
    """The page a request names, or ``None`` for none. A malformed one is a ``ValueError``."""
    scale = fps.parse_page_scale(spec)
    if scale is None or spec is None:
        return None
    text = spec.get("text")
    alone = spec.get("alone") is True
    frame = None if alone else _frame(spec.get("frame"))  # a layer alone has no place on a page
    return OriginFigure(scale, text if isinstance(text, Mapping) else {}, frame, alone)


def _frame(raw: Any) -> tuple[float, float, float, float] | None:
    """The frame when it is four fractions that leave a frame inside the page, else None."""
    try:
        left, top, right, bottom = (float(v) for v in raw)
    except (TypeError, ValueError):
        return None
    ok = 0.0 <= left < right <= 1.0 and 0.0 <= top < bottom <= 1.0
    return (left, top, right, bottom) if ok else None


def prepare(
    og: OriginFigure,
    st: FigureStyle,
    ov: Mapping[str, Any],
    styles: Sequence[Mapping[str, Any] | None] | None,
    width_in: float,
) -> Prepared:
    """The inputs with each Origin size times ``f``, for a figure ``width_in`` wide."""
    f = og.factor(width_in)
    typed = any(k in ov for k in _USER_TEXT)
    scaled, page_ov = (st, {}) if typed else fps.scaled_style(st, og.text, f)
    if "title_size" in ov:
        scaled = replace(scaled, title_font_size=st.title_font_size)
    if "legend_size" in ov:
        scaled = replace(scaled, legend_font_size=st.legend_font_size)
    # text the user sized is theirs: no text follows the page then
    text = {} if typed else dict(og.text)
    # a note with no size of its own keeps the plot's note size (the preset's), not the tick text's
    base = float(ov.get("font_size", st.font_size))
    # Origin's text at its fixed size beside the app's tick size; a note is Origin's even when the
    # user typed the page's text sizes, so its tick size is the page's (fps.panel_overrides)
    out = fps.panel_overrides(ov, text, f, base, fps.tick_pt(og.text))
    if out.get("annotations"):
        notes = out["annotations"]
        out["annotations"] = [n if n.get("size") else {**n, "size": base} for n in notes]
    rc_ov = {**out, **page_ov}
    if og.frame and not ov.get("margins") and not ov.get("page_pad"):
        left, top, right, bottom = og.frame  # the axes stand where Origin's frame stood on the page
        rc_ov["margins"] = {"left": left, "right": 1 - right, "top": top, "bottom": 1 - bottom}
    for key in ("label_size", "tick_size"):
        if key in ov:
            rc_ov[key] = ov[key]
    # `page_rc` keeps the frame, tick and symbol-edge widths in the preset's proportion to the text
    rc = fps.page_rc(st, text, f, origin=fps.tick_pt(text) is not None)
    return Prepared(f, base, scaled, rc_ov, fps.scale_styles(styles, f), rc, not typed)


def finish_origin(fig: Any, ax: Any, og: OriginFigure, pg: Prepared) -> None:
    """After the axes are drawn: the tick labels at Origin's size times ``f``; titles fitted."""
    if pg.ticks:
        fps.apply_ticks(fig, ax, og.text, pg.base)
    if og.frame and "margins" in pg.ov:  # a frame at Origin's place: titles and legend fit in
        if pg.ticks:
            _follow_ticks(fig, _keep_on_page(fig))
        fpf.fit_titles(fig, fig.axes)
        fpf.fit_legends(fig)


#: Tick labels are not decoded (they take the axis title's size) and our face is wider than
#: Origin's: at a frame near the page edge the y title can end up beyond it.
_TICK_SHRINK = 0.9
_TICK_MIN = 0.65


def _follow_ticks(fig: Any, scale: float) -> None:
    """The legend shrinks with the tick labels (F-1421): Origin's text keeps its ratio to Origin's
    ticks (``figure_origin_text``), so when the page cannot hold the fixed text and
    ``_keep_on_page`` shrinks the ticks, the legend goes down by the same factor. SOP_meas
    ``Graph73`` (6.89 x 1.9 in, legend and ticks both 6 pt in Origin) drew its legend at 10 pt
    beside 6.6 pt ticks and over the data. The axis titles are fitted to their own room
    (``fit_titles``)."""
    if scale >= 1.0:
        return
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is None:
            continue
        for text in [*legend.get_texts(), legend.get_title()]:
            if text.get_text().strip():
                text.set_fontsize(float(text.get_fontsize()) * scale)


def _keep_on_page(fig: Any) -> float:
    """Shrink the tick labels (not below ``_TICK_MIN``) until every title is on the page; the
    factor they were shrunk by (1 when they were not). A legend that finds its own room is not
    counted (``figure_legend_seat.unmeasured``): no number is made smaller for it."""
    with unmeasured(fig):
        return _shrunk_ticks(fig)


def _shrunk_ticks(fig: Any) -> float:
    renderer = fig.canvas.get_renderer()
    width, height = fig.get_size_inches()
    first = {
        id(a): a.xaxis.get_ticklabels()[0].get_fontsize()
        for a in fig.axes
        if a.xaxis.get_ticklabels()
    }
    scale = 1.0
    while scale * _TICK_SHRINK >= _TICK_MIN:
        box = fig.get_tightbbox(renderer)
        if min(box.x0, box.y0, width - box.x1, height - box.y1) >= -0.01:
            return scale
        scale *= _TICK_SHRINK
        for ax in fig.axes:
            if id(ax) in first:
                ax.tick_params(axis="both", which="both", labelsize=first[id(ax)] * scale)
    return scale

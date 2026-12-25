"""The panels' own titles on an exported page (F-1614): ``figure_panel_title``'s rule on the drawn
page, every text measured with matplotlib's renderer.

:func:`room_for_titles` runs once the page's text has settled and lowers the frames that need it;
the page is then drawn again. :func:`draw_panel_titles` runs last, when every other text stands
where it will be printed, and keeps clear of all of them. A legend above the frame is seated first
for both (``figure_legend_seat``): Origin prints the title beside it. A title is drawn at Origin's
ratio to the tick numbers (``figure_origin_text``) and shrinks with the page, as every imported
text does.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import replace
from typing import Any

from matplotlib.font_manager import FontProperties

from quantized.calc.figure_legend_seat import seat_before_layout
from quantized.calc.figure_legend_seat_clear import inside, twins
from quantized.calc.figure_origin_text import fixed_pt
from quantized.calc.figure_page_ink import page_ink_rc
from quantized.calc.figure_page_layout import rect_inside
from quantized.calc.figure_page_text_fit import panel_texts
from quantized.calc.figure_panel_title import (
    LINE_EM,
    Panel,
    PlacedTitle,
    Rect,
    legends_in_the_way,
    panel_titles,
)

__all__ = ["TITLE_GID", "draw_panel_titles", "room_for_titles", "titles_lost"]

TITLE_GID = "panel_title"
_MAX_PX = 36.0  # the screen's ceiling (``spatialPanelTitles.MAX_PX``)
_CSS = 96.0  # px per inch


class _Page:
    """The drawn page in CSS px, top-left origin."""

    def __init__(self, fig: Any) -> None:
        fig.canvas.draw()
        self.fig = fig
        self.renderer = fig.canvas.get_renderer()
        self.k: float = _CSS / fig.dpi
        w, h = fig.get_size_inches()
        self.width, self.height = float(w) * _CSS, float(h) * _CSS

    def box(self, bb: Any) -> Rect:
        k = self.k
        return bb.x0 * k, self.height - bb.y1 * k, bb.width * k, bb.height * k

    def measure(self, text: str, px: float) -> float:
        prop = FontProperties(size=px * 72.0 / _CSS)
        w, _h, _d = self.renderer.get_text_width_height_descent(text, prop, False)
        return float(w) * self.k


def _over_frame(legend: Any) -> bool:
    """Whether ``legend`` stands above its frame (``figure_legend_seat``): it moves with it."""
    above = getattr(legend, "_qz_above", None) is not None
    return above and legend.get_visible() and not getattr(legend, "_qz_inside", False)


def _riding(fig: Any, ax: Any) -> list[Any]:
    """The legends above the frame of ``ax``, its own or a second axis' on the same frame."""
    found = [a.get_legend() for a in twins(fig, ax)]
    return [g for g in found if g is not None and _over_frame(g)]


def _text_boxes(page: _Page) -> list[Rect]:
    """The page labels, the notes and the legends: what a title moves aside for."""
    r = page.renderer
    fig = page.fig
    found = [t for t in fig.texts if t.get_gid() != TITLE_GID]
    out = [t for ax in fig.axes for t in ax.texts] + found
    boxes = [t.get_window_extent(r) for t in out if t.get_visible() and t.get_text().strip()]
    legends = [ax.get_legend() for ax in fig.axes]
    boxes += [g.get_window_extent(r) for g in legends
              if g is not None and g.get_visible() and not _over_frame(g)]
    return [page.box(b) for b in boxes]


def _panels(page: _Page, ordered: Sequence[Any], base_pt: float) -> list[Panel] | None:
    held = getattr(page.fig, "qz_page_axes", None)
    if not held or len(held[0]) != len(ordered):
        return None
    axes, _insets = held
    plan = getattr(page.fig, "qz_band_plan", None)
    scale = min(1.0, plan.scale) if plan is not None else 1.0
    avoid = _text_boxes(page)
    out: list[Panel] = []
    for i, (ax, p, texts) in enumerate(
        zip(axes, ordered, panel_texts(page.fig, axes), strict=True)
    ):
        x, y, w, h = page.box(ax.get_window_extent(page.renderer))
        left = top = right = bottom = 0.0
        for kind, bb in texts:
            a, b, c, d = page.box(bb)
            if kind == "o":  # a multiplier stands at the frame's corner: beside a title
                avoid.append((a, b, c, d))
                continue
            left, right = max(left, x - a), max(right, a + c - x - w)
            bottom = max(bottom, b + d - y - h)
            if kind != "y":
                top = max(top, y - b)
        around = [q.page_rect if j != i else None for j, q in enumerate(ordered)]
        parent = next(
            (j for j, q in enumerate(around[:i]) if q and rect_inside(p.page_rect, [q])), -1
        )
        above = [
            page.box(g.get_window_extent(page.renderer)) for g in _riding(page.fig, ax)
        ]
        title = p.panel_title or {}
        size = fixed_pt(base_pt, float(title.get("pt") or 0.0), title.get("tick")) * scale
        out.append(
            Panel(
                rect=(x, y, w, h),
                out=(left, top, right, bottom),
                title=str(title.get("text") or ""),
                px=min(_MAX_PX * scale, size * _CSS / 72.0),
                parent=parent,
                held=bool(title.get("held")),
                riding=tuple((a - x, b - y, c, d) for a, b, c, d in above),
            )
        )
    return [replace(p, avoid=tuple(avoid)) if p.title else p for p in out]


def _wanted(ordered: Sequence[Any]) -> bool:
    return any(p.panel_title and str(p.panel_title.get("text") or "").strip() for p in ordered)


def titles_lost(fig: Any, ordered: Sequence[Any]) -> list[int]:
    """The panels of a finished page whose title was left off or shortened."""
    titles = getattr(fig, "qz_panel_titles", None) or ()
    pairs = enumerate(zip(ordered, titles, strict=False))
    return [i for i, (p, t) in pairs if (t is None or t.cut) and _wanted([p])]


def room_for_titles(
    fig: Any, ordered: Sequence[Any], base_pt: float, lost: Sequence[int] = ()
) -> list[Any] | None:
    """``ordered`` with the page rects lowered where a title needs the room, or None (no title, or
    every title already has it). ``lost`` (:func:`titles_lost`): these found no whole place
    on the page drawn with that room, because a text over their frame did not stay where it was
    measured. Their rows are lowered as far as the rule goes; None where that helps none of them."""
    if not _wanted(ordered):
        return None
    seat_before_layout(fig)  # (seated anew once the frames are where they stay)
    page = _Page(fig)
    panels = _panels(page, ordered, base_pt)
    if panels is None:
        return None
    rects, found = panel_titles(panels, 0.0, page.width, page.measure, most=lost)
    if lost and all(t is None or t.cut for t in (found[i] for i in lost)):
        return None
    if all(r == p.rect for r, p in zip(rects, panels, strict=True)):
        return None
    out: list[Any] = []
    for new, old, p in zip(rects, panels, ordered, strict=True):
        x, y, w, h = p.page_rect
        down = (new[1] - old.rect[1]) / page.height
        out.append(replace(p, page_rect=(x, y + down, w, h * new[3] / old.rect[3])))
    return out


def draw_panel_titles(
    fig: Any, ordered: Sequence[Any], base_pt: float, background: str | None = None
) -> list[PlacedTitle | None]:
    """Print every panel's title over its frame; the drawn ones, None where there is no room."""
    if not _wanted(ordered):
        return []
    page = _Page(fig)
    panels = _panels(page, ordered, base_pt)
    if panels is None:
        return []
    _, titles = panel_titles(panels, 0.0, page.width, page.measure, reserve=False)
    if taken := legends_in_the_way(panels, titles, 0.0, page.width, page.measure):
        for i in taken:
            for legend in _riding(fig, fig.qz_page_axes[0][i]):
                inside(legend)
        page = _Page(fig)
        panels = _panels(page, ordered, base_pt) or panels
        _, titles = panel_titles(panels, 0.0, page.width, page.measure, reserve=False)
    ink = page_ink_rc(background).get("axes.titlecolor")
    for t in titles:
        for k, line in enumerate(t.lines if t else ()):
            assert t is not None
            y = t.top + (k + 0.5) * LINE_EM * t.px
            fig.text(
                (t.left + t.width / 2) / page.width,
                1.0 - y / page.height,
                line,
                ha="center",
                va="center_baseline",
                fontsize=t.px * 72.0 / _CSS,
                gid=TITLE_GID,
                parse_math=False,
                **({"color": ink} if ink else {}),
            )
    fig.qz_panel_titles = titles
    return titles

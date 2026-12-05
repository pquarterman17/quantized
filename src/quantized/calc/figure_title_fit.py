"""An axis title or a plot title that does not fit its room: wrapped, then smaller, never cut.

Every export goes through ``figure_render.savefig_bytes``, which calls :func:`fit_titles` just
before the figure is written. A title is touched ONLY when it collides with something: the page
edge, a text of another axes (tick numbers, a neighbour's title), or the frame of another axes
(the panel below it). A figure whose titles collide with nothing is left exactly as it was, so
its bytes do not change.

For a title that collides (the Y title of a plot of many books, the title of a small page):

1. broken at its natural breaks (``", "``, ``"; "``, then spaces) into at most
   :data:`MAX_LINES` lines each no longer than the axis it names (the title's own axes: its
   height for a Y title, its width for an X title or a plot title);
2. else the same at a smaller size (:data:`SCALES` of its own size, the last being the least
   readable one);
3. the first of those that collides with nothing is kept; when none does the smallest is kept.

The words are never dropped or rewritten: a typed title keeps every character. A title with
math (``$``) is only scaled. A title the user gave a size (``axis_titles`` ``size``) is not
scaled, only wrapped. Pure layer: mutates the given figure's title artists.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.text import Text

from quantized.calc.figure_tick_fit import drawn_ticks

__all__ = ["MAX_LINES", "SCALES", "fit_titles", "wrap_title"]

MAX_LINES = 3  # lines of a wrapped title; one more is tried when none of these fits
SCALES = (1.0, 0.9, 0.8, 0.7)
_SEPARATORS = (", ", "; ", " ")
_SLACK_PX = 1.0
Box4 = tuple[float, float, float, float]


def _greedy(
    units: list[str], glue: str, width: float, measure: Callable[[str], float]
) -> list[str]:
    lines: list[str] = []
    cur = ""
    for u in units:
        trial = f"{cur}{glue}{u}" if cur else u
        if cur and measure(trial) > width:
            lines.append(cur)
            cur = u
        else:
            cur = trial
    lines.append(cur)
    return lines


def wrap_title(text: str, width: float, measure: Callable[[str], float]) -> str:
    """``text`` broken into lines no wider than ``width`` (as ``measure(line)`` reads it): at
    its ``", "`` / ``"; "`` breaks when every part fits, else at its spaces. A word wider than
    ``width`` stays whole. Math (``$``) and typed line breaks are left alone."""
    if "$" in text or "\n" in text:
        return text
    for sep in (", ", "; "):
        parts = text.split(sep)
        if len(parts) > 1 and all(measure(p) <= width for p in parts):
            marked = [p + sep.rstrip() for p in parts[:-1]] + [parts[-1]]
            return "\n".join(_greedy(marked, " ", width, measure))
    return "\n".join(_greedy(text.split(" "), " ", width, measure))


def _title_artists(ax: Axes) -> list[Text]:
    """The title texts of one axes: the plot title (centre, left, right) and both axis titles."""
    texts: list[Text] = [ax.xaxis.label, ax.yaxis.label, ax.title]
    for name in ("_left_title", "_right_title"):
        extra = getattr(ax, name, None)
        if isinstance(extra, Text):
            texts.append(extra)
    return texts


def _boxes(fig: Figure, rend: Any, skip: Text) -> list[Box4]:
    """Pixel boxes of everything a title must keep clear of: text of every axes (tick numbers and
    titles) except ``skip``."""
    out: list[Box4] = []
    for ax in fig.axes:
        if not ax.get_visible():
            continue
        texts = _title_artists(ax)
        if ax.name != "3d":
            texts += [*drawn_ticks(ax.xaxis), *drawn_ticks(ax.yaxis)]
        for t in texts:
            if t is skip or not t.get_visible() or not t.get_text().strip():
                continue
            bb = t.get_window_extent(rend)
            if bb.width > 0 and bb.height > 0:
                out.append((bb.x0, bb.y0, bb.x1, bb.y1))
    return out


def _frames_other(fig: Figure, rend: Any, own: Axes) -> list[Box4]:
    mine = own.get_window_extent(rend)
    out = []
    for ax in fig.axes:
        if ax is own or not ax.get_visible() or not ax.axison:
            continue
        bb = ax.get_window_extent(rend)
        nested = (
            bb.x0 >= mine.x0 - 1
            and bb.x1 <= mine.x1 + 1
            and bb.y0 >= mine.y0 - 1
            and bb.y1 <= mine.y1 + 1
        ) or (
            mine.x0 >= bb.x0 - 1
            and mine.x1 <= bb.x1 + 1
            and mine.y0 >= bb.y0 - 1
            and mine.y1 <= bb.y1 + 1
        )
        if not nested:
            out.append((bb.x0, bb.y0, bb.x1, bb.y1))
    return out


def _over(
    box: Box4,
    others: list[Box4],
    frames: list[Box4],
    page: tuple[float, float],
    margin: float = 0.0,
) -> float:
    """How far ``box`` is out of the page (or inside its ``margin`` of white) plus how deep it
    sits in other text and frames (px)."""
    x0, y0, x1, y1 = box
    total = max(0.0, margin - x0, margin - y0, x1 - page[0] + margin, y1 - page[1] + margin)
    total = total if total > _SLACK_PX else 0.0
    for o in [*others, *frames]:
        w = min(x1, o[2]) - max(x0, o[0])
        h = min(y1, o[3]) - max(y0, o[1])
        if w > _SLACK_PX and h > _SLACK_PX:
            total += min(w, h)
    return total


def _hits(box: Box4, others: list[Box4], frames: list[Box4], page: tuple[float, float]) -> bool:
    return _over(box, others, frames, page) > 0


def _score(fig: Figure, rend: Any, ax: Axes, lab: Text, page: tuple[float, float]) -> float:
    bb = lab.get_window_extent(rend)
    return _over(
        (bb.x0, bb.y0, bb.x1, bb.y1),
        _boxes(fig, rend, lab),
        _frames_other(fig, rend, ax),
        page,
        PAGE_MARGIN_PT * fig.dpi / 72.0,
    )


PAGE_MARGIN_PT = 2.5  # a title this close to the page edge counts as cut
ROOM_SHARE = 0.15  # the most the plot's edge moves inward for a title, as a share of the figure


def _single_frame(fig: Figure, rend: Any) -> bool:
    """Every visible axes shares one frame (twins, a plot with its extra Y axes): the app lays
    this figure out, and one edge can move without shearing a neighbour. A page of panels, a plot
    with a colour bar or an imported page (axes at fixed places) is not."""
    boxes = {
        tuple(round(v, 1) for v in ax.get_window_extent(rend).extents)
        for ax in fig.axes
        if ax.get_visible()
    }
    return len(boxes) == 1 and all(
        ax.get_subplotspec() is not None for ax in fig.axes if ax.get_visible()
    )


def _side(ax: Axes, role: str, lab: Text) -> str:
    if role == "y":
        return "right" if str(ax.yaxis.get_label_position()) == "right" else "left"
    if role == "x":
        return "top" if str(ax.xaxis.get_label_position()) == "top" else "bottom"
    return "top"


def _give_room(fig: Figure, rend: Any, side: str, px: float) -> bool:
    """Move the plot's ``side`` edge inward by ``px`` (to ``ROOM_SHARE`` of the figure in all)."""
    w, h = fig.bbox.width, fig.bbox.height
    used = fig.__dict__.setdefault("_qz_room", {})
    cap = ROOM_SHARE * (w if side in ("left", "right") else h)
    step = min(px, cap - used.get(side, 0.0))
    if step < 0.5:
        return False
    used[side] = used.get(side, 0.0) + step
    for ax in fig.axes:
        x0, y0, bw, bh = ax.get_position().bounds
        dx, dy = step / w, step / h
        if side == "left":
            ax.set_position((x0 + dx, y0, bw - dx, bh))
        elif side == "right":
            ax.set_position((x0, y0, bw - dx, bh))
        elif side == "bottom":
            ax.set_position((x0, y0 + dy, bw, bh - dy))
        else:
            ax.set_position((x0, y0, bw, bh - dy))
    return True


def _try(
    fig: Figure, rend: Any, ax: Axes, role: str, lab: Text, page: tuple[float, float], scale: float
) -> tuple[float, str]:
    """The wrapping (none, or 2 to 4 lines) of ``lab`` at ``scale`` that collides least."""
    text = lab.get_text() if "\n" not in lab.get_text() else lab.get_text().replace("\n", " ")
    span = ax.get_window_extent(rend)
    room = span.height if role == "y" else span.width
    if role == "title":
        room = min(room, page[0])
    lab.set_fontsize(float(getattr(lab, "_qz_size0", lab.get_fontsize())) * scale)
    props = lab.get_fontproperties()

    def measure(s: str) -> float:
        return float(rend.get_text_width_height_descent(s, props, False)[0])

    total = measure(text)
    best = (1e18, text)
    tried: set[str] = set()
    widths = (
        [room]
        if total <= room
        else [room, *(max(total / n * 1.08, 1.0) for n in range(2, MAX_LINES + 2))]
    )
    for width in widths:
        wrapped = text if width == room and total <= room else wrap_title(text, width, measure)
        if wrapped in tried:
            continue
        tried.add(wrapped)
        lab.set_text(wrapped)
        fig.canvas.draw()
        score = _score(fig, rend, ax, lab, page)
        if score < best[0] - 0.5:
            best = (score, wrapped)
        if score == 0:
            break
    return best


def _fit_one(
    fig: Figure, rend: Any, ax: Axes, role: str, lab: Text, page: tuple[float, float]
) -> bool:
    """Wrap, then give room, then shrink ``lab`` when it collides; True when it was changed."""
    if _score(fig, rend, ax, lab, page) == 0:
        return False
    lab._qz_size0 = float(lab.get_fontsize())  # type: ignore[attr-defined]
    sized = bool(getattr(lab, "_qz_user_size", False))
    score, text = _try(fig, rend, ax, role, lab, page, 1.0)
    lab.set_text(text)
    for _ in range(3):  # give room: the plot's edge moves in by what is still in the way
        if score == 0 or not _single_frame(fig, rend):
            break
        if not _give_room(fig, rend, _side(ax, role, lab), score + 2.0):
            break
        fig.canvas.draw()
        score, text = _try(fig, rend, ax, role, lab, page, 1.0)
        lab.set_text(text)
    if score > 0 and not sized:
        best = (score, 1.0, text)
        for scale in SCALES[1:]:
            sc, tx = _try(fig, rend, ax, role, lab, page, scale)
            if sc < best[0] - 0.5:
                best = (sc, scale, tx)
            if sc == 0:
                break
        lab.set_fontsize(float(lab._qz_size0) * best[1])  # type: ignore[attr-defined]
        lab.set_text(best[2])
    else:
        lab.set_fontsize(float(lab._qz_size0))  # type: ignore[attr-defined]
    return True


def fit_titles(fig: Figure, *, tight: bool = False, draw: bool = True) -> int:
    """Fit every colliding title of ``fig`` (see the module doc); returns how many it changed."""
    try:
        if draw:
            fig.canvas.draw()
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    except Exception:
        return 0
    page = (1e9, 1e9) if tight else (fig.bbox.width, fig.bbox.height)
    changed = 0
    for ax in list(fig.axes):
        if not ax.get_visible() or ax.name in ("3d", "polar"):
            continue
        for lab in _title_artists(ax):
            if not lab.get_text().strip() or not lab.get_visible():
                continue
            role = "y" if lab is ax.yaxis.label else "x" if lab is ax.xaxis.label else "title"
            changed += _fit_one(fig, rend, ax, role, lab, page)
    return changed

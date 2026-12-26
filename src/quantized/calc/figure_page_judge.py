"""What is still wrong with a finished page: names or numbers left out, text on text, on a frame of
another panel or off the page, text too small to read (:func:`judge_page`).

``figure_page_plan`` asks this of every page it tries and keeps the one with the least wrong.
Everything is measured on the drawn figure, in points of the WRITTEN page (a page laid out wider
is drawn smaller by its reduction).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_reduction import LEAST_PT, reduction

__all__ = [
    "AxisKey",
    "Faults",
    "axis_has_numbers",
    "axis_names",
    "judge_page",
    "note_cure",
    "text_sizes",
]

_CLASH_PT = 1.1  # boxes that share less than this read as side by side
_LEAST_CURE = 0.5
_WEIGHTS = {"lost": 10.0, "blank": 10.0, "clash": 4.0, "off": 4.0, "cut": 2.0, "small": 0.5}
_NAME = 4.0  # a category name cut short: "Temperate w..." and "Temperate c..." read alike
_MOST_SMALL = 8.0  # small text counts for less than one name left out

AxisKey = tuple[int, int, str]  # panel, axes on that panel's frame (0 = its own), "x" or "y"


@dataclass(frozen=True)
class Faults:
    lost: tuple[AxisKey, ...] = ()  # axes without the title they were given
    blank: tuple[AxisKey, ...] = ()  # axes with fewer than two numbers that had more
    clash: int = 0  # texts on another text, or on another panel's frame
    off: int = 0  # texts past the page's edge
    cut: int = 0  # titles shortened
    names: int = 0  # category names shortened
    small: int = 0  # texts under LEAST_PT that are larger on the page at full size
    # the text scale that would part every pair that a smaller scale can part (1 = no such pair)
    cure: float = 1.0

    def score(self) -> float:
        return (
            _WEIGHTS["lost"] * len(self.lost)
            + _WEIGHTS["blank"] * len(self.blank)
            + _WEIGHTS["clash"] * self.clash
            + _WEIGHTS["off"] * self.off
            + _WEIGHTS["cut"] * self.cut
            + _NAME * self.names
            + min(_WEIGHTS["small"] * self.small, _MOST_SMALL)
        )


def _axes_of(fig: Any) -> list[tuple[int, int, Any]]:
    """Every axes drawn on a panel's frame: (panel, which of them, axes)."""
    held = getattr(fig, "qz_page_axes", None)
    own = list(held[0]) if held else []
    out = []
    for i, ax in enumerate(own):
        twins = [o for o in fig.axes if o not in own and same_frame(o, ax)]
        out += [(i, k, a) for k, a in enumerate((ax, *twins)) if a.axison and a.get_visible()]
    return out


def _numbers(axis: Any) -> list[Any]:
    lo, hi = sorted(axis.get_view_interval())
    tol = (hi - lo) * 1e-6
    return [
        t
        for tick in axis.get_major_ticks()
        if lo - tol <= tick.get_loc() <= hi + tol
        for t in (tick.label1, tick.label2)
        if _shown(t)
    ]


def _shown(text: Any) -> bool:
    return bool(text.get_visible() and str(text.get_text()).strip())


def _flat(text: Any) -> str:
    return " ".join(str(text).split())


def axis_has_numbers(axis: Any) -> bool:
    """Whether the axis prints a number inside its range."""
    axis.get_majorticklabels()  # the formatter writes the texts without a draw
    return bool(_numbers(axis))


def axis_names(fig: Any) -> dict[AxisKey, tuple[str, int]]:
    """The title and the count of numbers of every axis of a page just built, before anything had
    to be made to fit."""
    out: dict[AxisKey, tuple[str, int]] = {}
    for i, k, ax in _axes_of(fig):
        for which, axis in (("x", ax.xaxis), ("y", ax.yaxis)):
            if axis.get_visible():
                axis.get_majorticklabels()  # the formatter writes the texts without a draw
                title = _flat(axis.label.get_text()) if _shown(axis.label) else ""
                thinned = getattr(axis.get_major_formatter(), "hidden", ())  # figure_page_polish
                out[(i, k, which)] = (title, len(_numbers(axis)) + len(thinned))
    return out


def text_sizes(fig: Any) -> tuple[float, float]:
    """The size of the page's axis numbers (the usual one of its axes) and the size of its smallest
    text that is not smaller than that floor allows, in points as laid out."""
    numbers: list[float] = []
    sizes: list[float] = []
    for _i, _k, ax in _axes_of(fig):
        for axis in (ax.xaxis, ax.yaxis):
            if axis.get_visible():
                numbers += [float(t.get_fontsize()) for t in _numbers(axis)[:1]]
                sizes += [float(axis.label.get_fontsize())] if _shown(axis.label) else []
    usual = float(np.median(numbers)) if numbers else LEAST_PT
    return max(usual, LEAST_PT), min([v for v in sizes if v >= LEAST_PT] + [max(usual, LEAST_PT)])


def note_cure(fig: Any) -> float:
    """The scale at which the notes and legends of a page just built would clear the texts they
    stand on (1 = they stand on none, or no scale would help)."""
    texts = _texts(fig, fig.canvas.get_renderer())
    placed = [t.kind in ("note", "legend", "page") for t in texts]
    return _clashes(texts, _CLASH_PT * fig.dpi / 72.0, placed)[1]


@dataclass
class _Text:
    owner: int  # the panel whose axes it belongs to, -1 for the page
    kind: str
    box: tuple[float, float, float, float]
    text: str
    pt: float


def _texts(fig: Any, renderer: Any) -> list[_Text]:
    out: list[_Text] = []

    def add(owner: int, kind: str, t: Any) -> None:
        if not _shown(t):
            return
        b = t.get_window_extent(renderer)
        if b.width > 0 and np.isfinite([b.x0, b.y0, b.x1, b.y1]).all():
            box = (float(b.x0), float(b.y0), float(b.x1), float(b.y1))
            out.append(_Text(owner, kind, box, str(t.get_text()), float(t.get_fontsize())))

    for i, _k, ax in _axes_of(fig):
        for axis in (ax.xaxis, ax.yaxis):
            if axis.get_visible():
                axis.get_tightbbox(renderer)  # places the numbers and the title
                for t in _numbers(axis):
                    add(i, "number", t)
                add(i, "title", axis.label)
                add(i, "number", axis.get_offset_text())
        for t in (*ax.texts, ax.title, ax._left_title, ax._right_title):
            add(i, "note", t)
        legend = ax.get_legend()
        if legend is not None and legend.get_visible():
            for t in legend.get_texts():
                add(i, "legend", t)
    for t in fig.texts:
        add(-1, "page", t)
    return out


def _overlap(a: Any, b: Any) -> tuple[Any, Any]:
    w = np.minimum(a[:, None, 2], b[None, :, 2]) - np.maximum(a[:, None, 0], b[None, :, 0])
    h = np.minimum(a[:, None, 3], b[None, :, 3]) - np.maximum(a[:, None, 1], b[None, :, 1])
    return w, h


def _clashes(
    texts: Sequence[_Text], tol: float, one_of: Sequence[bool] | None = None
) -> tuple[int, float]:
    """Pairs of texts on each other (``one_of``: only pairs with one of these), and the scale that
    would part all of those that a scale of at least :data:`_LEAST_CURE` can part (each text shrinks
    about its own middle)."""
    if len(texts) < 2:
        return 0, 1.0
    boxes = np.array([t.box for t in texts])
    w, h = _overlap(boxes, boxes)
    n, cure = 0, 1.0
    for i, j in zip(*np.nonzero(np.triu((w > tol) & (h > tol), 1)), strict=True):
        a, b = texts[i], texts[j]
        if a.kind == b.kind == "legend":
            continue
        if one_of is not None and not (one_of[i] or one_of[j]):
            continue
        if a.text == b.text and np.abs(boxes[i] - boxes[j]).max() < 3 * tol:
            continue  # one text drawn by two panels on one frame
        n += 1
        mid = np.abs(boxes[i][:2] + boxes[i][2:] - boxes[j][:2] - boxes[j][2:]) / 2
        half = (boxes[i][2:] - boxes[i][:2] + boxes[j][2:] - boxes[j][:2]) / 2
        apart = float((mid / half).max())
        cure = min(cure, apart) if apart >= _LEAST_CURE else cure
    return n, cure


def _on_frames(fig: Any, texts: Sequence[_Text], renderer: Any, tol: float) -> int:
    """Texts of one panel that lie on the frame of another one beside it."""
    held = getattr(fig, "qz_page_axes", None)
    if not held or not texts:
        return 0
    frames = np.array(
        [
            (b.x0, b.y0, b.x1, b.y1)
            for b in (ax.get_window_extent(renderer) for ax in held[0])
        ]
    )
    fw, fh = _overlap(frames, frames)
    apart = ~((fw > 3 * tol) & (fh > 3 * tol))  # an inset or a layer is no neighbour
    w, h = _overlap(np.array([t.box for t in texts]), frames)
    on = (w > tol) & (h > tol)
    drawn = np.array([bool(ax.axison) for ax in held[0]])
    return sum(
        bool((on[k] & drawn & (apart[t.owner] if t.owner >= 0 else False)).any())
        for k, t in enumerate(texts)
    )


def judge_page(fig: Any, names: Mapping[AxisKey, tuple[str, int]]) -> Faults:
    """What is wrong with the finished page ``fig``; ``names`` (:func:`axis_names`) says what its
    axes were given."""
    fig.draw_without_rendering()
    renderer = fig.canvas.get_renderer()
    shared = [_flat(t.get_text()) for t in fig.texts if t.get_gid() == "shared_y_title"]
    lost: list[AxisKey] = []
    blank: list[AxisKey] = []
    cut = names_cut = 0
    for i, n, ax in _axes_of(fig):
        for which, axis in (("x", ax.xaxis), ("y", ax.yaxis)):
            title, count = names.get((i, n, which), ("", 0))
            if title:
                now = _flat(axis.label.get_text()) if _shown(axis.label) else ""
                if not now and not any(s.rstrip("…") in title for s in shared):
                    lost.append((i, n, which))
                elif now and now != title:
                    cut += 1
            shown = _numbers(axis)
            names_cut += sum(t.get_text().rstrip().endswith("…") for t in shown)
            if count >= 2 and len(shown) < 2:
                blank.append((i, n, which))
    texts = _texts(fig, renderer)
    k = reduction(fig)
    tol = _CLASH_PT / k * fig.dpi / 72.0
    clash, cure = _clashes(texts, tol)
    clash += _on_frames(fig, texts, renderer, tol)
    page_w, page_h = float(fig.bbox.width), float(fig.bbox.height)
    off = sum(
        t.box[0] < -tol or t.box[1] < -tol or t.box[2] > page_w + tol or t.box[3] > page_h + tol
        for t in texts
    )
    small = sum(t.pt * k < LEAST_PT - 0.05 for t in texts)
    return Faults(tuple(lost), tuple(blank), clash, off, cut, names_cut, small, cure)

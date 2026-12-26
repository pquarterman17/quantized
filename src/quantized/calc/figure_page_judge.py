"""What is still wrong with a finished page: names or numbers left out, text on text, on a frame of
another panel or off the page, text too small to read (:func:`judge_page`).

``figure_page_plan`` asks this of every page it tries and keeps the one with the least wrong.
Everything is measured on the figure as it will be written, in points of the WRITTEN page (a page
laid out wider is drawn smaller by its reduction). Only what a reader sees counts: texts whose
boxes overlap and whose letters do not (``figure_text_ink``) are no fault.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from quantized.calc.figure_page_frames import same_frame
from quantized.calc.figure_reduction import LEAST_PT, reduction
from quantized.calc.figure_text_ink import Box, Ink

__all__ = [
    "AxisKey",
    "Faults",
    "PageText",
    "axis_has_numbers",
    "axis_names",
    "judge_page",
    "note_cure",
    "page_texts",
    "text_sizes",
    "touching_panels",
]

_LEAST_CURE = 0.5
_SAME_PX = 4.0
_WEIGHTS = {"lost": 10.0, "blank": 10.0, "clash": 4.0, "off": 4.0, "cut": 2.0, "small": 0.5}
_NAME = 4.0  # a category name cut short: "Temperate w..." and "Temperate c..." read alike
_MOST_SMALL = 8.0  # small text counts for less than one name left out

AxisKey = tuple[int, int, str]  # panel, axes on that panel's frame (0 = its own), "x" or "y"


@dataclass(frozen=True)
class Faults:
    lost: tuple[AxisKey, ...] = ()  # axes without the title they were given
    blank: tuple[AxisKey, ...] = ()  # axes with fewer than two numbers that had more
    clash: int = 0  # texts whose letters touch another text, or lie on another panel's frame
    off: int = 0  # texts cut by the page's edge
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


def touching_panels(fig: Any) -> tuple[set[frozenset[int]], set[int]]:
    """What a reader sees of panels too close: the pairs where letters of one lie on letters or on
    the frame of the other, and the panels with letters cut by the page's edge."""
    renderer = fig.canvas.get_renderer()
    texts, ink = page_texts(fig, renderer), Ink(fig)
    cut = {t.owner for t in texts if ink.off_page(t.art, t.box)}
    if not texts:
        return set(), cut
    boxes = np.array([t.box for t in texts])
    w, h = _overlap(boxes, boxes)
    owner = np.array([t.owner for t in texts])
    near = np.triu((w > 0) & (h > 0) & (owner[:, None] != owner[None, :]), 1)
    pairs = {
        frozenset((texts[a].owner, texts[b].owner))
        for a, b in zip(*np.nonzero(near), strict=True)
        if ink.touch(texts[a].art, texts[a].box, texts[b].art, texts[b].box)
    }
    for f, ax in enumerate(fig.qz_page_axes[0]):
        frame = _box_of(ax.get_window_extent(renderer))
        pairs |= {frozenset((t.owner, f)) for t in texts if ink.on(t.art, t.box, frame)}
    return pairs, cut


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
    texts = page_texts(fig, fig.canvas.get_renderer())
    placed = [t.kind in ("note", "legend", "page") for t in texts]
    return _clashes(Ink(fig), texts, placed)[1]


@dataclass
class PageText:
    """One text of the page, as drawn."""

    owner: int  # the panel whose axes it belongs to, -1 for the page
    kind: str
    box: Box
    text: str
    pt: float
    art: Any
    axis: str = ""  # which of the panel's axes a number or a title belongs to: "x0", "y1" (a twin)


def _box_of(b: Any) -> Box:
    return (float(b.x0), float(b.y0), float(b.x1), float(b.y1))


def page_texts(fig: Any, renderer: Any) -> list[PageText]:
    """Every text of the page with its box."""
    out: list[PageText] = []

    def add(owner: int, kind: str, t: Any, axis: str = "") -> None:
        if not _shown(t):
            return
        b = t.get_window_extent(renderer)
        if b.width > 0 and np.isfinite([b.x0, b.y0, b.x1, b.y1]).all():
            box = _box_of(b)
            out.append(
                PageText(owner, kind, box, str(t.get_text()), float(t.get_fontsize()), t, axis)
            )

    for i, k, ax in _axes_of(fig):
        for which, axis in ((f"x{k}", ax.xaxis), (f"y{k}", ax.yaxis)):
            if axis.get_visible():
                axis.get_tightbbox(renderer)  # places the numbers and the title
                for t in _numbers(axis):
                    add(i, "number", t, which)
                add(i, "title", axis.label, which)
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
    ink: Ink, texts: Sequence[PageText], one_of: Sequence[bool] | None = None
) -> tuple[int, float]:
    """Pairs of texts whose letters touch (``one_of``: only pairs with one of these), and the scale
    that would part the boxes of all those that a scale of at least :data:`_LEAST_CURE` can part
    (each text shrinks about its own middle)."""
    if len(texts) < 2:
        return 0, 1.0
    boxes = np.array([t.box for t in texts])
    w, h = _overlap(boxes, boxes)
    n, cure = 0, 1.0
    for i, j in zip(*np.nonzero(np.triu((w > 0) & (h > 0), 1)), strict=True):
        a, b = texts[i], texts[j]
        if a.kind == b.kind == "legend":
            continue
        if one_of is not None and not (one_of[i] or one_of[j]):
            continue
        if a.text == b.text and np.abs(boxes[i] - boxes[j]).max() < _SAME_PX:
            continue  # one text drawn by two panels on one frame
        if not ink.touch(a.art, a.box, b.art, b.box):
            continue
        n += 1
        mid = np.abs(boxes[i][:2] + boxes[i][2:] - boxes[j][:2] - boxes[j][2:]) / 2
        half = (boxes[i][2:] - boxes[i][:2] + boxes[j][2:] - boxes[j][:2]) / 2
        apart = float((mid / half).max())
        cure = min(cure, apart) if apart >= _LEAST_CURE else cure
    return n, cure


def _on_frames(fig: Any, ink: Ink, texts: Sequence[PageText], renderer: Any) -> int:
    """Texts of one panel that lie on the frame of another one beside it."""
    held = getattr(fig, "qz_page_axes", None)
    if not held or not texts:
        return 0
    frames = np.array(
        [(b.x0, b.y0, b.x1, b.y1) for b in (ax.get_window_extent(renderer) for ax in held[0])]
    )
    fw, fh = _overlap(frames, frames)
    apart = ~((fw > _SAME_PX) & (fh > _SAME_PX))  # an inset or a layer is no neighbour
    w, h = _overlap(np.array([t.box for t in texts]), frames)
    drawn = np.array([bool(ax.axison) for ax in held[0]])
    on = (w > 0) & (h > 0) & drawn
    return sum(
        any(ink.on(t.art, t.box, tuple(frames[f])) for f in np.flatnonzero(on[k] & apart[t.owner]))
        for k, t in enumerate(texts)
        if t.owner >= 0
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
    texts = page_texts(fig, renderer)
    k, ink = reduction(fig), Ink(fig)
    clash, cure = _clashes(ink, texts)
    clash += _on_frames(fig, ink, texts, renderer)
    off = sum(ink.off_page(t.art, t.box) for t in texts)
    small = sum(t.pt * k < LEAST_PT - 0.05 for t in texts)
    return Faults(tuple(lost), tuple(blank), clash, off, cut, names_cut, small, cure)

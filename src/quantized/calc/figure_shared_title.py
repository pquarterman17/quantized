"""One Y title over a stack of panels (the export twin of ``lib/panelSharedTitle.ts``).

A Y title longer than its own short panel borrows the room of the panels stacked above and below
it that have no Y title (Origin pages do this by hand: one "Spin asymmetry" text over a stack of
short panels), and panels in a stack with the SAME title share one. The title is drawn once,
centred on the group, as ``fig.text`` where the owner's own title stood; the members' own titles are
not drawn. A title that fits its panel, and a panel with no free neighbour, are not touched. Units
are CSS px (96 per inch); ``tests/fixtures/wire/shared_title.json`` pins both sides to the same
cases.

Pure layer: the decision is plain data; :func:`share_titles` mutates the given figure.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from quantized.calc.figure_page_bands import GLYPH_EM, ellipsize

__all__ = ["Cell", "Shared", "share_titles", "shared_y_titles"]

_SCALES = (1.0, 0.9, 0.8, 0.7)
_AIR = 8.0
_MIN_CHARS = 3
_NEAR = 0.1  # a gap under this share of the lower panel's height is a stack


@dataclass(frozen=True)
class Cell:
    rect: tuple[float, float, float, float]  # left, top, width, height
    label: str
    px: float
    inset: bool = False


@dataclass(frozen=True)
class Shared:
    owner: int
    members: tuple[int, ...]
    drop: tuple[int, ...]
    text: str
    label: str
    scale: float


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return min(a1, b1) - max(a0, b0)


def _neighbours(cells: Sequence[Cell]) -> tuple[list[int], list[int]]:
    below = [-1] * len(cells)
    above = [-1] * len(cells)
    for i, a in enumerate(cells):
        if a.inset:
            continue
        for j, b in enumerate(cells):
            if i == j or b.inset:
                continue
            gap = b.rect[1] - (a.rect[1] + a.rect[3])
            near = -1 <= gap <= _NEAR * min(a.rect[3], b.rect[3])
            same = _overlap(a.rect[0], a.rect[0] + a.rect[2], b.rect[0], b.rect[0] + b.rect[2]) > (
                0.5 * min(a.rect[2], b.rect[2])
            )
            if near and same and (below[i] < 0 or b.rect[1] < cells[below[i]].rect[1]):
                below[i] = j
    for i, j in enumerate(below):
        if j >= 0:
            above[j] = i
    return below, above


def _length(c: Cell) -> float:
    return len(c.label) * GLYPH_EM * c.px


def shared_y_titles(cells: Sequence[Cell]) -> list[Shared]:
    """The groups of ``cells`` (the screen's ``sharedYTitles``)."""
    below, above = _neighbours(cells)
    taken: set[int] = set()
    out: list[Shared] = []
    for i, c in enumerate(cells):
        if c.inset or not c.label or i in taken or _length(c) <= c.rect[3] - _AIR:
            continue
        label = c.label
        chain = [i]

        def span(chain: list[int] = chain) -> float:
            return sum(cells[j].rect[3] for j in chain)

        def free(j: int, same: bool, chain: list[int] = chain, label: str = label) -> bool:
            if j < 0 or j in taken or j in chain:
                return False
            return cells[j].label == label if same else not cells[j].label

        j = below[i]
        while free(j, True):
            chain.append(j)
            j = below[j]
        j = above[i]
        while free(j, True):
            chain.insert(0, j)
            j = above[j]
        up = down = 0
        while span() - _AIR < _length(c):
            lo, hi = above[chain[0]], below[chain[-1]]
            if down <= up and free(hi, False):
                chain.append(hi)
                down += 1
            elif free(lo, False):
                chain.insert(0, lo)
                up += 1
            elif free(hi, False):
                chain.append(hi)
                down += 1
            else:
                break
        if len(chain) < 2:
            continue
        taken.update(chain)
        room = span() - _AIR
        scale = next((s for s in _SCALES if _length(c) * s <= room), _SCALES[-1])
        chars = math.floor(room / (GLYPH_EM * c.px * scale))
        if _length(c) * scale <= room:
            text = label
        else:
            text = ellipsize(label, chars) if chars >= _MIN_CHARS else ""
        drop = tuple(j for j in chain if cells[j].label == label)
        out.append(Shared(i, tuple(chain), drop, text, label, scale))
    return out


def _ticks_left(ax: Any, renderer: Any) -> float:
    """The left edge of the Y tick labels of ``ax`` (its frame's edge when it shows none)."""
    ax.yaxis.get_tightbbox(renderer)  # places the ticks
    lo, hi = sorted(ax.yaxis.get_view_interval())
    boxes = [
        t.label1.get_window_extent(renderer)
        for t in ax.yaxis.get_major_ticks()
        if lo <= t.get_loc() <= hi and t.label1.get_visible() and t.label1.get_text()
    ]
    return float(min((b.x0 for b in boxes), default=ax.get_window_extent(renderer).x0))


def share_titles(fig: Any, axes: Sequence[Any], insets: Sequence[bool] = ()) -> int:
    """Share the Y titles of ``axes`` (the page's panels, all drawn) where one does not fit its
    panel; returns how many groups were made."""
    renderer = fig.canvas.get_renderer()
    css = 96.0 / fig.dpi
    height = fig.bbox.height
    cells: list[Cell] = []
    for k, ax in enumerate(axes):
        box = ax.get_window_extent(renderer)
        label = ax.yaxis.label
        text = str(label.get_text()) if label.get_visible() else ""
        cells.append(
            Cell(
                (box.x0 * css, (height - box.y1) * css, box.width * css, box.height * css),
                text.strip(),
                float(label.get_fontsize()) * 96.0 / 72.0,
                bool(insets[k]) if k < len(insets) else False,
            )
        )
    groups = shared_y_titles(cells)
    for g in groups:
        owner = axes[g.owner].yaxis.label
        boxes = [axes[j].get_window_extent(renderer) for j in g.members]
        y = (min(b.y0 for b in boxes) + max(b.y1 for b in boxes)) / 2
        size = float(owner.get_fontsize())
        # left of the widest tick labels of the stack, as far as one line of the title is high
        left = min(_ticks_left(axes[j], renderer) for j in g.members)
        x = left - 0.6 * size * g.scale * fig.dpi / 72.0
        colour = owner.get_color()
        for j in g.drop:
            axes[j].set_ylabel("")
            if not g.text:
                axes[j].yaxis._qz_title = g.label  # figure_page_left_out names it
        if g.text:
            shared = fig.text(
                x / fig.bbox.width,
                y / fig.bbox.height,
                g.text,
                rotation=90,
                ha="center",
                va="center",
                fontsize=size * g.scale,
                color=colour,
                gid="shared_y_title",
            )
            if g.text != g.label:
                shared._qz_cut_on = axes[g.owner]
    return len(groups)

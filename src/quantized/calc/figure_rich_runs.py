"""Colour, size, font and underline runs inside one title, on export (``calc.rich_spans`` is the
parser).

matplotlib draws one text in one colour and size, so a title with runs is drawn as a
``RunsOverlay``: the figure's own title artist stays where the layout put it with its PLAIN text
(made invisible, at the largest run's size, so the layout reserves its room exactly as for any
title), and the overlay draws the runs side by side about the middle of that artist's box, at
the same angle. The screen does the same about the middle of the band
(``lib/richtextCanvas.ts``, ``layoutRun``): runs share a baseline that sits 0.28 em below the
line's middle, an underline 0.12 em below the baseline, 0.07 em thick (1 px at least).

A run with a font of its own is regular weight; the others keep the title's weight. Math
(``$...$``) inside a run goes through the same guard as every label (``safe_mathtext_label``).
"""

from __future__ import annotations

import math
from typing import Any

from matplotlib.artist import Artist
from matplotlib.font_manager import FontProperties
from matplotlib.lines import Line2D
from matplotlib.text import Text
from matplotlib.transforms import IdentityTransform

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_title_wrap import ELLIPSIS
from quantized.calc.rich_spans import Run

__all__ = ["RunsOverlay", "attach_runs"]

_BASELINE_EM = 0.28  # the baseline sits this far below the middle of the line
_UNDERLINE_EM = 0.12
_RULE_EM = 0.07
_LINE_EM = 1.2  # one row of a title with typed breaks


def figure_of(artist: Artist) -> Any:
    fig = artist.get_figure(root=False)
    if fig is None:
        raise ValueError("a title artist must belong to a figure")
    return fig


class RunsOverlay(Artist):
    """Draws ``runs`` about the middle of ``anchor``'s box, turned as ``anchor`` is."""

    def __init__(
        self, anchor: Text, runs: list[Run], base_pt: float, edge_align: bool = False
    ) -> None:
        super().__init__()
        self._anchor = anchor
        self._runs = runs
        self._base_pt = base_pt
        self.reserve = base_pt
        self._edge_align = edge_align  # a plot title: starts / ends at the anchor's edge
        self._ink = anchor.get_color()
        self._weight = anchor.get_fontweight()
        self._style = anchor.get_fontstyle()
        self._family = anchor.get_fontfamily()
        self.set_in_layout(False)

    def _rows(self) -> list[list[Run]]:
        """What the anchor holds, line by line, in the runs' styles. Its lines are the typed
        ones, broken at a space or cut with an ellipsis by the title fit, or (on a figure page)
        with the last ones left out."""
        chars = [(ch, run.st) for run in self._runs for ch in run.text]
        rows: list[list[Run]] = []
        at = 0

        def add(row: list[Run], ch: str, st: Any) -> None:
            if row and row[-1].st == st:
                row[-1] = Run(row[-1].text + ch, st)
            else:
                row.append(Run(ch, st))

        for line in self._anchor.get_text().split("\n"):
            row: list[Run] = []
            rows.append(row)
            st = chars[min(at, len(chars) - 1)][1]
            for want in line.strip():
                while at < len(chars) and chars[at][0] != want and chars[at][0].isspace():
                    at += 1
                if at < len(chars) and chars[at][0] == want:
                    st = chars[at][1]
                    at += 1
                elif want == ELLIPSIS:  # cut here: the rest of this word is not drawn
                    while at < len(chars) and not chars[at][0].isspace():
                        at += 1
                elif want == "\\":  # an escape the label guard added
                    continue
                add(row, want, st)
            # the break that ended this line (one only: a blank typed line is a line too)
            while at < len(chars) and chars[at][0].isspace() and chars[at][0] != "\n":
                at += 1
            if at < len(chars) and chars[at][0] == "\n":
                at += 1
        return rows

    def _child(self, run: Run, rotation: float) -> Text:
        props = FontProperties(
            family=run.st.get("family") or self._family,
            weight="normal" if run.st.get("family") else self._weight,
            style=self._style,
            size=run.st.get("pt", self._base_pt),
        )
        child = Text(
            0.0, 0.0, safe_mathtext_label(run.text), fontproperties=props,
            color=run.st.get("color", self._ink), rotation=rotation,
            rotation_mode="anchor", ha="left", va="baseline", transform=IdentityTransform(),
        )
        child.set_figure(figure_of(self))
        return child

    def draw(self, renderer: Any) -> None:
        if not self.get_visible() or not self._anchor.get_visible():
            return
        fig = figure_of(self)
        box = self._anchor.get_window_extent(renderer)
        cx, cy = (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2
        deg = float(self._anchor.get_rotation())
        cos, sin = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        if not any("\n" in r.text for r in self._runs):
            self._draw_row(renderer, fig, self._runs, box, (cx, cy), (cos, sin), 1.0)
            return
        rows = self._rows()
        scale = float(self._anchor.get_fontsize()) / self.reserve
        px = fig.dpi / 72.0 * _LINE_EM * scale  # each row as high as its own largest run
        highs = [
            max((r.st.get("pt", self._base_pt) for r in row), default=self._base_pt) * px
            for row in rows
        ]
        fit = min(1.0, box.height / sum(highs))
        top = cy + sum(highs) * fit / 2
        for row, high in zip(rows, highs, strict=True):
            if row:
                mid = (cx, top - high * fit / 2)
                self._draw_row(renderer, fig, row, box, mid, (cos, sin), scale)
            top -= high * fit

    def _draw_row(
        self, renderer: Any, fig: Any, runs: list[Run], box: Any,
        mid: tuple[float, float], turn: tuple[float, float], scale: float,
    ) -> None:
        cx, cy = mid
        cos, sin = turn
        deg = float(self._anchor.get_rotation())
        if scale != 1.0:  # the title fit made the title smaller: its runs with it
            runs = [
                Run(r.text, {**r.st, "pt": r.st.get("pt", self._base_pt) * scale}) for r in runs
            ]
        px_per_pt = fig.dpi / 72.0
        flat = [self._child(r, 0.0) for r in runs]
        widths = [c.get_window_extent(renderer).width for c in flat]
        total = sum(widths)
        biggest = max(r.st.get("pt", self._base_pt) for r in runs) * px_per_pt
        x = -total / 2
        if self._edge_align:
            ha = self._anchor.get_horizontalalignment()
            x = {"left": -box.width / 2, "right": box.width / 2 - total}.get(ha, x)
        for run, width in zip(runs, widths, strict=True):
            size_px = run.st.get("pt", self._base_pt) * px_per_pt
            base = -_BASELINE_EM * biggest

            def at(dx: float, dy: float) -> tuple[float, float]:
                return cx + cos * dx - sin * dy, cy + sin * dx + cos * dy

            child = self._child(run, deg)
            child.set_position(at(x, base))
            child.draw(renderer)
            if run.st.get("u"):
                y = base - _UNDERLINE_EM * size_px
                x0, y0 = at(x, y)
                x1, y1 = at(x + width, y)
                rule = Line2D(
                    [x0, x1], [y0, y1], transform=IdentityTransform(),
                    color=run.st.get("color", self._ink),
                    linewidth=max(1.0, _RULE_EM * size_px) / px_per_pt,
                )
                rule.set_figure(fig)
                rule.draw(renderer)
            x += width


def attach_runs(
    anchor: Text,
    runs: list[Run],
    thick_is_height: bool = True,
    edge_align: bool = False,
    overlay_type: type[RunsOverlay] = RunsOverlay,
) -> RunsOverlay:
    """Draw ``runs`` in place of ``anchor``'s text: the anchor keeps its plain text for the layout
    but is not drawn.

    The layout reserves the anchor's box. When the title lies along its axis
    (``thick_is_height``) what it takes of the band is the height of its tallest run, so the
    anchor is set at the largest run's size; turned across the axis it is the length that
    counts, so the anchor takes the average size weighted by characters (a run of 20 pt among 10
    pt ones must not leave a gap)."""
    base = float(anchor.get_fontsize())
    sizes = [(len(r.text), float(r.st.get("pt", base))) for r in runs]
    if thick_is_height:
        reserve = max(s for _, s in sizes)
    else:
        reserve = sum(n * s for n, s in sizes) / sum(n for n, _ in sizes)
    overlay = overlay_type(anchor, runs, base, edge_align)
    overlay.reserve = reserve  # the anchor's size before any title fit
    anchor.set_fontsize(reserve)
    anchor.set_alpha(0.0)
    fig = figure_of(anchor)
    overlay.set_zorder(10)
    fig.add_artist(overlay)
    return overlay

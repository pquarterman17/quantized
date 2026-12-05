"""Colour, size, font and underline runs inside a NOTE, on export (``calc.rich_spans`` parses).

A note is placed by its anchor and aligned by ``ha`` / ``va`` (``calc.figure_overrides`` makes
it with ``ax.annotate``), and turned about that point (``rotation_mode="anchor"``). With runs
the annotation keeps the plain text, undrawn, and a ``NoteRunsOverlay`` draws the runs from the
same point with the same alignment and turn: a line is its runs side by side on a shared
baseline, a line break starts a new line (pitch = the note's line spacing times the height of
a line at the largest size), an underline sits 0.12 em under its run. The note's FRAME (box,
fill, line, opacity) is drawn by the overlay too, around the block it measured, so the box fits
the runs as on the screen (``lib/annotationGeometry.ts`` measures the same runs).
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping
from typing import Any

from matplotlib.artist import Artist
from matplotlib.font_manager import FontProperties
from matplotlib.lines import Line2D
from matplotlib.patches import Polygon
from matplotlib.text import Text
from matplotlib.transforms import IdentityTransform

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_rich_runs import figure_of
from quantized.calc.figure_text_halo import halo_run
from quantized.calc.rich_spans import RICH_MAX, Run, parse_spans, strip_spans

__all__ = ["NoteRunsOverlay", "attach_note_runs", "note_run_lines"]

_UNDERLINE_EM = 0.12
_RULE_EM = 0.07
_PX_TO_PT = 0.75


def note_run_lines(rich: Any, plain: str) -> list[list[Run]] | None:
    """The runs of each line of a note, or None when ``rich`` is not the source of exactly
    ``plain`` (stale, damaged, or no span in it at all). Lines split on a line break; the tags
    of one line close in that line."""
    if not isinstance(rich, str) or not 0 < len(rich) <= RICH_MAX:
        return None
    src = rich.replace("\r\n", "\n").split("\n")
    txt = plain.replace("\r\n", "\n").split("\n")
    if len(src) != len(txt):
        return None
    lines: list[list[Run]] = []
    for s, t in zip(src, txt, strict=True):
        if strip_spans(s) != t:
            return None
        lines.append(parse_spans(s) or ([Run(t, {})] if t else []))
    return lines if any(parse_spans(s) for s in src) else None


class NoteRunsOverlay(Artist):
    """The runs (and the frame) of ``anchor``, an ``Annotation`` whose own text is not drawn."""

    def __init__(
        self, anchor: Any, lines: list[list[Run]], base_pt: float, frame: Mapping[str, Any] | None
    ) -> None:
        super().__init__()
        self._anchor = anchor
        self._lines = lines
        self._base_pt = base_pt
        self._frame = frame
        self._ink = anchor.get_color()
        self._weight = anchor.get_fontweight()
        self._style = anchor.get_fontstyle()
        self._family = anchor.get_fontfamily()
        self.set_in_layout(False)

    def _props(self, run: Run) -> FontProperties:
        return FontProperties(
            family=run.st.get("family") or self._family,
            weight="normal" if run.st.get("family") else self._weight,
            style=self._style,
            size=run.st.get("pt", self._base_pt),
        )

    def _child(self, run: Run, rotation: float) -> Text:
        child = Text(
            0.0, 0.0, safe_mathtext_label(run.text), fontproperties=self._props(run),
            color=run.st.get("color", self._ink), rotation=rotation,
            rotation_mode="anchor", ha="left", va="baseline", transform=IdentityTransform(),
        )
        child.set_figure(figure_of(self))
        return child

    def draw(self, renderer: Any) -> None:
        anchor = self._anchor
        if not self.get_visible() or not anchor.get_visible():
            return
        fig = figure_of(self)
        px_per_pt = fig.dpi / 72.0
        deg = float(anchor.get_rotation())
        cos, sin = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        px0, py0 = anchor._get_xy_display()

        def at(dx: float, dy: float) -> tuple[float, float]:
            return px0 + cos * dx - sin * dy, py0 + sin * dx + cos * dy

        widths = [
            [self._child(r, 0.0).get_window_extent(renderer).width for r in line]
            for line in self._lines
        ]
        line_w = [sum(w) for w in widths]
        block_w = max(line_w, default=0.0)
        sizes = [r.st.get("pt", self._base_pt) for line in self._lines for r in line]
        biggest = max(sizes or [self._base_pt])
        _, h, d = renderer.get_text_width_height_descent("lp", FontProperties(size=biggest), False)
        spacing = anchor.get_linespacing()
        pitch = (float(spacing) if isinstance(spacing, (int, float)) else 1.2) * h
        block_h = (len(self._lines) - 1) * pitch + h
        ha, va = anchor.get_horizontalalignment(), anchor.get_verticalalignment()
        left = {"left": 0.0, "center": -block_w / 2, "right": -block_w}.get(ha, 0.0)
        top = {"top": 0.0, "center": block_h / 2, "bottom": block_h}.get(va, h - d)
        if self._frame is not None:
            self._draw_frame(renderer, at, (left, top, block_w, block_h), px_per_pt)
        multi = getattr(anchor, "_multialignment", None) or ha
        halo = getattr(anchor, "_qz_halo_rich", None)
        for k, line in enumerate(self._lines):
            slack = block_w - line_w[k]
            x = left + {"left": 0.0, "center": slack / 2, "right": slack}.get(multi, 0.0)
            base = top - k * pitch - (h - d)
            for run, width in zip(line, widths[k], strict=True):
                child = self._child(run, deg)
                child.set_position(at(x, base))
                if halo is not None:  # a crossed imported note: its halo, a copy
                    halo_run(child, halo[0], halo[1], renderer)
                child.draw(renderer)
                if run.st.get("u"):
                    size_px = run.st.get("pt", self._base_pt) * px_per_pt
                    y = base - _UNDERLINE_EM * size_px
                    (xa, ya), (xb, yb) = at(x, y), at(x + width, y)
                    rule = Line2D(
                        [xa, xb], [ya, yb], transform=IdentityTransform(),
                        color=run.st.get("color", self._ink),
                        linewidth=max(1.0, _RULE_EM * size_px) / px_per_pt,
                    )
                    rule.set_figure(fig)
                    rule.draw(renderer)
                x += width

    def _draw_frame(
        self,
        renderer: Any,
        at: Callable[[float, float], tuple[float, float]],
        block: tuple[float, float, float, float],
        px_per_pt: float,
    ) -> None:
        left, top, bw, bh = block
        f = self._frame or {}
        pad = float(f.get("pad", 4)) * _PX_TO_PT * px_per_pt
        fill = f.get("fill") or "white"
        none = fill == "none" or (isinstance(fill, str) and len(fill) == 9 and fill.endswith("00"))
        width = f.get("width")
        corners = [
            at(left - pad, top + pad), at(left + bw + pad, top + pad),
            at(left + bw + pad, top - bh - pad), at(left - pad, top - bh - pad),
        ]
        patch = Polygon(
            corners, closed=True, transform=IdentityTransform(),
            facecolor="none" if none else fill,
            edgecolor="none" if width is not None and float(width) == 0
            else f.get("stroke") or "black",
            linewidth=float(width) if width is not None else 1.0,
            alpha=f.get("opacity", 1.0),
        )
        patch.set_figure(figure_of(self))
        patch.draw(renderer)


def attach_note_runs(anchor: Any, lines: list[list[Run]], frame: Mapping[str, Any] | None) -> None:
    """Draw ``lines`` in place of the annotation's text (kept, undrawn, so its place and the
    figure's layout do not change)."""
    anchor._qz_runs = True  # its text is drawn by the overlay, and so is its halo
    overlay = NoteRunsOverlay(anchor, lines, float(anchor.get_fontsize()), frame)
    anchor.set_alpha(0.0)
    fig = figure_of(anchor)
    overlay.set_zorder(anchor.get_zorder() + 0.1)
    fig.add_artist(overlay)

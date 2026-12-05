"""Colour, size, font and underline runs inside a legend row's text, on export.

The canvas draws a row's text with spans (``LegendLook.rich``, ``lib/legendRowRich.tsx``). The
request carries the span sources of the first legend's rows beside the rest of its look
(``text_fonts.legend.row_rich``: ``{"<series position>": "<tagged source>"}``,
``lib/legendLookWire.ts``). matplotlib draws one text in one colour and size, so a row with runs
is drawn as a :class:`~quantized.calc.figure_rich_runs.RunsOverlay`: the legend's own text keeps
its PLAIN text, undrawn, at the largest run's size so the legend reserves the room, and the
overlay draws the runs from the left edge of that text's box (the legend's rows are left
aligned), on a shared baseline, an underline 0.12 em under its run.

A source is used only for a row whose drawn text is exactly the source without its tags (a
renamed row, or a source of another release, is ignored: its plain text is drawn). The row is
found by that text, not by position, so a layout that builds its own legend (facets, an x-break
figure, a page panel) draws the same runs; two rows of one text take the sources in position
order. Pure layer; called from :func:`quantized.calc.figure_legend_look.style_look`.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_rich_runs import RunsOverlay, attach_runs
from quantized.calc.rich_spans import RICH_MAX, parse_spans, strip_spans

__all__ = ["attach_legend_runs", "validate_rich"]

_MAX_ROWS = 500


def validate_rich(rich: Any) -> None:
    """Raise ``ValueError`` on a malformed ``rich`` map (a source that is no text, a bad key)."""
    if rich is None:
        return
    if not isinstance(rich, Mapping) or len(rich) > _MAX_ROWS:
        raise ValueError("legend row_rich must be a map of series positions to span sources")
    for key, src in rich.items():
        if not (isinstance(key, str) and key.isascii() and key.isdigit() and len(key) <= 4):
            raise ValueError("legend row_rich keys must be series positions")
        if not (isinstance(src, str) and len(src) <= RICH_MAX):
            raise ValueError("legend row_rich values must be span sources")


class _LegendRunsOverlay(RunsOverlay):
    """The runs of one legend row: drawn only while the legend is still one of its axes'
    artists (a legend built to score a position, then removed or replaced, is never drawn and
    its texts have no place)."""

    legend: Any = None

    def draw(self, renderer: Any) -> None:
        host = None if self.legend is None else self.legend.axes
        if self.legend is not None and (host is None or self.legend not in host.get_children()):
            return  # removed, or replaced by the legend drawn instead
        super().draw(renderer)


def attach_legend_runs(legend: Any, look: Mapping[str, Any]) -> None:
    """Draw the runs of ``look["row_rich"]`` in place of the rows' plain texts (module doc)."""
    rich = look.get("row_rich")
    if not isinstance(rich, Mapping) or not rich:
        return
    pending = [
        (strip_spans(src), runs)
        for _, src in sorted(rich.items(), key=lambda kv: int(kv[0]))
        if isinstance(src, str) and (runs := parse_spans(src))
    ]
    for text in legend.get_texts():
        for k, (plain, runs) in enumerate(pending):
            if plain == text.get_text():
                overlay = attach_runs(text, runs, edge_align=True, overlay_type=_LegendRunsOverlay)
                if isinstance(overlay, _LegendRunsOverlay):
                    overlay.legend = legend
                del pending[k]
                break

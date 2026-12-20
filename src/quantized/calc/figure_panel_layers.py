"""Graph layers on a figure of several panels (an x-break row, a facet grid).

A one-plot figure draws ``overrides["layers"]`` over its axes (``figure_layers.apply_layers``).
A figure of several panels used to draw none of them, and said nothing. The frontend decides which
panel each layer belongs to (``frontend/src/lib/layerPanels.ts``: the one rule the screen and the
export share) and sends it as ``panel``, the panel's index, on each layer; the layer's ``at`` is
then
a fraction of THAT panel's axes, as on the screen. This module draws each layer on its panel with
the same ``apply_layers`` (so a results table keeps its clear-spot, legend and beside rules) and
says, as a figure warning, how many layers it could not place: a layer with no ``panel``, or one
naming a panel the figure does not have, is never drawn on a guess.

Pure layer: matplotlib objects in, artists out.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_layers import apply_layers
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["draw_panel_layers"]


def _unplaced_note(count: int) -> str:
    noun = "layer" if count == 1 else "layers"
    return (
        f"{count} graph {noun} could not be placed on a panel of this figure and "
        f"{'is' if count == 1 else 'are'} not drawn."
    )


def draw_panel_layers(axes: Sequence[Any], ov: Mapping[str, Any]) -> list[Any]:
    """Draw ``ov["layers"]`` on the ``axes`` they name (``panel``), in layer order per panel.
    Returns the artists drawn; notes a warning for every layer left out."""
    by_panel: dict[int, list[Mapping[str, Any]]] = {}
    left_out = 0
    for spec in ov.get("layers") or []:
        panel = spec.get("panel")
        if isinstance(panel, int) and not isinstance(panel, bool) and 0 <= panel < len(axes):
            by_panel.setdefault(panel, []).append(spec)
        else:
            left_out += 1
    drawn: list[Any] = []
    for panel in sorted(by_panel):
        drawn.extend(apply_layers(axes[panel], {**ov, "layers": by_panel[panel]}))
    if left_out:
        note_figure_warning(_unplaced_note(left_out))
    return drawn

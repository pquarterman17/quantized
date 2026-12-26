"""A graph layer whose axis record cannot be read is named on the page's other layers (F-1669).

``figures_opju`` skips such a layer (it never guesses a range), and the page then opened without
it and without a word. The layers of the page that are read now say ``layers_not_read``: the
1-based numbers of the ones that are not, a layer Origin hides (F-1526) left out. The apply names
them and the import's fidelity note lists the code. A page with no readable layer at all is
reported as a graph not recovered (``opju_graph_pages``).
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opj_layer_hidden import opju_layer_hidden

__all__ = ["UnreadLayers"]


class UnreadLayers:
    """The skipped layers of one project, by page."""

    def __init__(self) -> None:
        self._of: dict[int, list[int]] = {}

    def skip(self, b: bytes, anchor: int, page: int, layer: int) -> None:
        """Remember layer ``layer`` of graph page ``page``, unless Origin hides it."""
        if not opju_layer_hidden(b, anchor):
            self._of.setdefault(page, []).append(layer)

    def note(self, figures: list[dict[str, Any]]) -> None:
        """Stamp ``layers_not_read`` on the graph-page figures (they still carry ``_page_idx``)."""
        for f in figures:
            gone = self._of.get(f["_page_idx"]) if f["_graph_page"] else None
            if gone:
                f["layers_not_read"] = list(gone)

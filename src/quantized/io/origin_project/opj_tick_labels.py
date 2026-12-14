"""Which axes of an ``.opj`` layer show NO tick numbers (``layer.x|y.showLabels`` = 0, F-1066).

The tail of a graph layer holds twelve plain axis records (519 bytes, 515 in older builds; type
byte ``0x0B`` at offset 6), the same records an ``.opju`` packs as runs (:mod:`opju_tick_labels`,
F-883): per axis two records of side flags and the axis records, X first, then Y. Byte 38 of a
side record holds that side's "show numbers" flag (``0x40`` / ``0x80`` shown, 0 hidden). An axis
whose two sides both read 0 is ``showLabels == 0`` and Origin draws no numbers on it; the figure
says so with ``tick_labels_hidden``, the key the ``.opju`` reader already sends, so screen and
export both honour it.

Origin 2026b COM read-back (``layer.x.showLabels`` / ``layer.y.showLabels``) of the 484 figure
layers of the corpus ``.opj`` it lists by page: X called hidden on 128 and Origin hides all 128 (7
hidden by Origin are not claimed, 349 shown and unclaimed); Y called hidden on 144, all hidden by
Origin (1 not claimed, 339 shown and unclaimed); 0 contradicted. A layer without exactly twelve
such records, or whose side records lack ``f7 ff``, claims nothing.

Pure library: blocks in, a dict out.
"""

from __future__ import annotations

from collections.abc import Sequence

from quantized.io.origin_project.opju_tick_labels import hidden_label_axes_of_records

__all__ = ["opj_axis_records", "opj_hidden_label_axes"]

_RECORD_SIZES = (515, 519)  # 515 in older builds (XMCD), 519 from 4.3116 on
_RECORD_TYPE = 0x0B


def opj_axis_records(blocks: Sequence[tuple[int, bytes]], start: int, end: int) -> list[bytes]:
    """The plain axis records (type byte ``0x0B``, 515 or 519 bytes) of ``blocks[start:end]``."""
    return [
        payload
        for size, payload in blocks[start:end]
        if size in _RECORD_SIZES and len(payload) > 6 and payload[6] == _RECORD_TYPE
    ]


def opj_hidden_label_axes(
    blocks: Sequence[tuple[int, bytes]], start: int, end: int
) -> dict[str, list[str]]:
    """``{"tick_labels_hidden": ["x", "y"]}`` for a layer's ``blocks[start:end]``, or ``{}``."""
    return hidden_label_axes_of_records(opj_axis_records(blocks, start, end))

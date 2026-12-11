"""Proof that a curve's own Y offset was READ, not merely absent (F-908).

``curve_style_offset.offset_fields`` reports a non-zero Y offset and says nothing for a zero
one, so "no ``yOffset``" means either "Origin draws it unshifted" or "the record's offset block
has another layout and nothing was read". A layer whose plots Origin shifts (an offset-stacked
page) may only be drawn when every plot's own offset is known, so the import's extractor
(``row_windows``) tags each curve whose offset block is aligned (the four scalers read exactly
1.0, the offset a finite number) with the transient key :data:`OFFSET_ALIGNED`.
``opju_layer_kind.apply_layer_kinds`` consumes the tag and strips it from every curve, so it
never reaches the wire; ``extract_figures_opju`` without ``row_windows`` strips it itself.
Pure library: bytes in, a dict out.
"""

from __future__ import annotations

import math
import struct
from typing import Any

from quantized.io.origin_project.curve_style_offset import (
    LINE_FAMILY,
    SCALER_OFFS,
    STYLE_BYTE_OFF,
    Y_OFFSET_OFF,
)

__all__ = ["OFFSET_ALIGNED", "offset_block_aligned", "offset_proof_fields", "strip_offset_proof"]

OFFSET_ALIGNED = "offsetAligned"  # transient: stripped by ``apply_layer_kinds``


def offset_block_aligned(record: bytes) -> bool:
    """Whether a line-family record holds a readable offset block (zero included)."""
    if len(record) < Y_OFFSET_OFF + 8 or record[STYLE_BYTE_OFF] not in LINE_FAMILY:
        return False
    if any(struct.unpack_from("<d", record, o)[0] != 1.0 for o in SCALER_OFFS):
        return False
    value = struct.unpack_from("<d", record, Y_OFFSET_OFF)[0]
    return math.isfinite(value) and abs(value) <= 1e30


def offset_proof_fields(record: bytes) -> dict[str, bool]:
    """``{OFFSET_ALIGNED: True}`` where the record's offset block was readable, else ``{}``."""
    return {OFFSET_ALIGNED: True} if offset_block_aligned(record) else {}


def strip_offset_proof(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` without the transient :data:`OFFSET_ALIGNED` tag on any curve."""
    return [_strip(f) for f in figs]


def _strip(fig: dict[str, Any]) -> dict[str, Any]:
    curves = fig.get("curves")
    if not isinstance(curves, list) or not any(
        isinstance(c, dict) and OFFSET_ALIGNED in c for c in curves
    ):
        return fig
    return {
        **fig,
        "curves": [
            {k: v for k, v in c.items() if k != OFFSET_ALIGNED} if isinstance(c, dict) else c
            for c in curves
        ],
    }

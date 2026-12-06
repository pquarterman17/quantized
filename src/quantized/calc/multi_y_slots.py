"""How far apart the right-hand Y axes stand (``frontend/src/lib/multiY.ts``'s twin).

Every right axis but the outermost takes a fixed slot, so the k-th sits at the sum of the slots
inside it: :data:`SLOT_PT` for a number axis, :data:`DATE_SLOT_PT` for a calendar axis, whose labels
(``2026-03-04 00:00``) do not fit the narrow one. The screen draws the same sizes
(``MULTI_Y_SLOT_PT`` / ``MULTI_Y_DATE_SLOT_PT``). Pure.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

__all__ = ["DATE_SLOT_PT", "SLOT_PT", "slot_pt"]

#: One right-axis slot, points -- ``MULTI_Y_SLOT_PT`` (the screen draws it as ``ptToPx``).
SLOT_PT = 60.0
#: The slot of a date axis: a tick mark, the longest date label, and the title beside it.
DATE_SLOT_PT = 120.0


def slot_pt(fmt: Mapping[str, Any] | None) -> float:
    """The slot of an axis whose tick format is ``fmt``."""
    return DATE_SLOT_PT if (fmt or {}).get("mode") in ("date", "time", "datetime") else SLOT_PT

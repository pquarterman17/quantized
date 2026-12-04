"""The dash patterns of a line for the publication renderer: Origin's kinds and a custom list.

The Python twin of ``frontend/src/lib/dashList.ts``; ``tests/fixtures/wire/dash_list.json``
(written by the canvas test) pins the table, the validation and what each style draws on both
sides. Lengths are in points (the canvas reads its CSS px as points, like every width in the
app). ``dashed`` and ``dotted`` are the two kinds that predate the list: the export keeps
drawing them with matplotlib's ``--`` and ``:`` (scaled by the line width) so no existing figure
changes; the five newer kinds and a custom list are absolute points here. An odd list repeats
itself (``evenDash``).

matplotlib scales a dash tuple by the line width (``lines.scale_dashes``), so an absolute
pattern is handed over divided by the width; a later ``set_linewidth`` (the page export's scale)
then scales the dashes with the line, as it does a drawn style.

Pure layer: no fastapi/pydantic imports."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

__all__ = [
    "DASH_PATTERN",
    "LEGACY_KINDS",
    "MAX_DASH_ENTRIES",
    "MAX_DASH_PT",
    "dash_linestyle",
    "dash_pattern",
    "even_dash",
    "valid_dash_list",
]

DASH_PATTERN: dict[str, tuple[float, ...]] = {
    "dashed": (8, 4),
    "dotted": (2, 4),
    "dashdot": (8, 4, 2, 4),
    "dashdotdot": (8, 4, 2, 4, 2, 4),
    "shortdash": (4, 2),
    "shortdot": (1, 2),
    "shortdashdot": (4, 2, 1, 2),
}
LEGACY_KINDS = ("solid", "dashed", "dotted")
MAX_DASH_ENTRIES = 8
MAX_DASH_PT = 50.0


def valid_dash_list(v: Any) -> bool:
    """A custom list worth drawing (``validDashList``)."""
    return (
        isinstance(v, (list, tuple))
        and 1 <= len(v) <= MAX_DASH_ENTRIES
        and all(
            not isinstance(n, bool)
            and isinstance(n, (int, float))
            and math.isfinite(n)
            and 0 < n <= MAX_DASH_PT
            for n in v
        )
    )


def even_dash(lengths: list[float] | tuple[float, ...]) -> list[float]:
    """``lengths`` as on / off pairs (an odd list is repeated once)."""
    out = [float(n) for n in lengths]
    return out + out if len(out) % 2 else out


def dash_pattern(kind: Any, custom: Any = None) -> list[float] | None:
    """The dash lengths (points) of ``kind``, or None (solid, unknown, invalid custom list)."""
    if kind == "custom":
        return even_dash(custom) if valid_dash_list(custom) else None
    pattern = DASH_PATTERN.get(kind) if isinstance(kind, str) else None
    return list(pattern) if pattern else None


def dash_linestyle(
    spec: Mapping[str, Any], linewidth: float
) -> tuple[float, tuple[float, ...]] | None:
    """matplotlib's ``(offset, dashes)`` for a style whose ``line`` is drawn in absolute points
    (a newer kind or a custom list), or None (solid, a legacy kind, nothing valid)."""
    kind = spec.get("line")
    if kind in LEGACY_KINDS:
        return None
    pattern = dash_pattern(kind, spec.get("dash"))
    if pattern is None:
        return None
    lw = max(float(linewidth), 1e-6)
    return (0.0, tuple(d / lw for d in pattern))

"""The dash patterns of a line for the publication renderer: Origin's kinds and a custom list.

The Python twin of ``frontend/src/lib/dashList.ts``; ``tests/fixtures/wire/dash_list.json``
(written by the canvas test) pins the table, the validation and what each style draws on both
sides. Lengths are in points (the canvas reads its CSS px as points, like every width in the
app). ``dashed`` and ``dotted`` are the two kinds that predate the list: the export keeps
drawing them with matplotlib's ``--`` and ``:`` (scaled by the line width) so no existing figure
changes; the five newer kinds and a custom list are absolute points here. An odd list repeats
itself (``evenDash``).

The five newer kinds take Origin's OWN lengths (``docs/origin_re/specimens_w52.md`` section 5),
which grow with the line width (``origin_dash_list``): the same function of the width as the
canvas's ``originDashList``, so the pattern is looked up at the width of the line it is drawn on.

A ``dashed`` / ``dotted`` line whose style carries ``dash: "origin"`` (an imported Origin curve)
draws Origin's lengths of that kind at its width instead of its own; the marker means nothing on
any other kind.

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
    "ORIGIN_MARK",
    "ORIGIN_DASH",
    "MAX_DASH_ENTRIES",
    "MAX_DASH_PT",
    "dash_linestyle",
    "dash_pattern",
    "even_dash",
    "origin_dash_list",
    "valid_dash_list",
]

#: The two kinds that predate the list: fixed lengths (points); the export keeps matplotlib's own.
DASH_PATTERN: dict[str, tuple[float, ...]] = {"dashed": (8, 4), "dotted": (2, 4)}
#: Origin's own lengths (points) along a line 1, 2 and 4 pt wide, on / off pairs (specimens_w52 s5).
ORIGIN_DASH: dict[str, tuple[tuple[float, ...], ...]] = {
    "dashed": ((5.6, 4.6), (11.2, 10.3), (21.7, 19.9)),
    "dotted": ((2, 4.1), (3.5, 9.4), (6.8, 18)),
    "dashdot": ((6.6, 2, 2, 2.1), (13.2, 5.2, 3.5, 5.2), (25.7, 10, 6.8, 10)),
    "dashdotdot": (
        (5.2, 2, 2, 2, 2, 2),
        (10.1, 5.2, 3.5, 5.2, 3.5, 5.2),
        (19.7, 10, 6.8, 10, 6.8, 10),
    ),
    "shortdash": ((3, 1.7), (5.5, 4.2), (10.8, 8)),
    "shortdot": ((1.6, 0.7), (2.2, 2.2), (4.1, 4.1)),
    "shortdashdot": ((4.4, 1.2, 1.6, 1.1), (8.5, 3.1, 2.2, 3.2), (16.7, 6, 4.1, 6.1)),
}
LEGACY_KINDS = ("solid", "dashed", "dotted")
#: ``SeriesStyle.dash`` on a dashed / dotted line: Origin's lengths of that kind at its width.
ORIGIN_MARK = "origin"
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


def origin_dash_list(kind: str, width: float) -> list[float] | None:
    """Origin's lengths of ``kind`` on a line ``width`` pt wide (``originDashList``): the nearest
    measured widths blended, the 1 pt set below 1 pt, proportional above 4 pt."""
    rows = ORIGIN_DASH.get(kind)
    if rows is None:
        return None
    a, b, c = rows
    w = float(width) if math.isfinite(width) else 1.5

    def mix(p: tuple[float, ...], q: tuple[float, ...], t: float) -> list[float]:
        return [v + (q[i] - v) * t for i, v in enumerate(p)]

    if w <= 1:
        out = list(a)
    elif w >= 4:
        out = [v * w / 4 for v in c]
    elif w <= 2:
        out = mix(a, b, w - 1)
    else:
        out = mix(b, c, (w - 2) / 2)
    return [math.floor(v * 100 + 0.5) / 100 for v in out]


def dash_pattern(kind: Any, custom: Any = None, width: float = 1.5) -> list[float] | None:
    """The dash lengths (points) of ``kind`` on a line ``width`` pt wide, or None (solid, unknown,
    invalid custom list)."""
    if kind == "custom":
        return even_dash(custom) if valid_dash_list(custom) else None
    if not isinstance(kind, str):
        return None
    pattern = DASH_PATTERN.get(kind)
    if (
        pattern
    ):  # dashed / dotted: the app's own lengths, or Origin's where the style carries the marker
        return origin_dash_list(kind, width) if custom == ORIGIN_MARK else list(pattern)
    return origin_dash_list(kind, width)


def dash_linestyle(
    spec: Mapping[str, Any], linewidth: float
) -> tuple[float, tuple[float, ...]] | None:
    """matplotlib's ``(offset, dashes)`` for a style whose ``line`` is drawn in absolute points
    (a newer kind or a custom list), or None (solid, a legacy kind, nothing valid)."""
    kind = spec.get("line")
    if kind == "solid" or (kind in LEGACY_KINDS and spec.get("dash") != ORIGIN_MARK):
        return None
    lw = max(float(linewidth), 1e-6)
    pattern = dash_pattern(kind, spec.get("dash"), lw)
    if pattern is None:
        return None
    return (0.0, tuple(d / lw for d in pattern))

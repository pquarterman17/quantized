"""A top X axis whose typed From / To follows the bottom range the export draws.

With the bottom X limits typed the screen solves the range once into ``factor`` /
``shift``. With the bottom axis autoscaled the screen (uPlot) and the export
(matplotlib) each autoscale on their own, so the request carries ``rangeFrom`` /
``rangeTo`` and each renderer maps the bottom axis' minimum to ``rangeFrom`` and
its maximum to ``rangeTo`` over the range it draws. This module is the export's
half; ``frontend/src/lib/axisTopRange.ts`` is the screen's twin, and
``tests/fixtures/wire/axis_top_range.json`` pins both to the same answers.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Iterator, Mapping, Sequence
from typing import Any


def _finite(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def has_top_range(top: Mapping[str, Any]) -> bool:
    """True for a linear top axis that carries a typed range of its own."""
    ends = (top.get("rangeFrom"), top.get("rangeTo"))
    return top.get("kind") == "linear" and all(_finite(v) for v in ends)


def top_at_range(top: Mapping[str, Any], lo: float, hi: float) -> dict[str, Any]:
    """``top`` over a bottom axis [lo, hi]: ``rangeFrom`` at its minimum, ``rangeTo`` at its max."""
    if not has_top_range(top):
        return dict(top)
    rest = {k: v for k, v in top.items() if k not in ("rangeFrom", "rangeTo")}
    a, b = float(top["rangeFrom"]), float(top["rangeTo"])
    lo, hi = min(lo, hi), max(lo, hi)
    if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo) or a == b:
        return {**rest, "factor": 1.0, "shift": 0.0}
    factor = (b - a) / (hi - lo)
    return {**rest, "factor": factor, "shift": a - factor * lo}


class LiveTop(Mapping[str, Any]):
    """A read-only view of ``top`` that resolves its typed range against the axis limits per read.

    The export's top-axis code reads the mapping lazily (matplotlib autoscales
    just before the draw), so the resolved ``factor`` / ``shift`` always match the
    bottom range that is actually drawn.
    """

    def __init__(self, top: Mapping[str, Any], limits: Callable[[], Sequence[float]]) -> None:
        self._top = top
        self._limits = limits

    def _now(self) -> dict[str, Any]:
        lo, hi = self._limits()[:2]
        return top_at_range(self._top, lo, hi)

    def __getitem__(self, key: str) -> Any:
        return self._now()[key]

    def __iter__(self) -> Iterator[str]:
        return iter(self._now())

    def __len__(self) -> int:
        return len(self._now())

    def get(self, key: str, default: Any = None) -> Any:  # one resolve, not one per Mapping hop
        return self._now().get(key, default)

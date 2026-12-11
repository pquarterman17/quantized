"""The colours and dashes of a normal Q-Q page's four curves as the stage's Q-Q looks (F-905).

The page's curves are the scatter, the reference line and the lower and upper percentile lines
(``opju_qq``). Their colours and dashes are the F-430 / F-436 curve-record fields the import reads
for every curve (``curve["color"]``, ``curve["lineStyle"]``); the one-property specimens
(``qq_pareto_looks/qq_looks``, Origin 2026b COM, F-903) move exactly: the scatter colour record 1
bytes 306 to 308, the reference line colour record 2 bytes 362 to 364, the lower band colour
record 3 bytes 362 to 365, the reference line dash record 2 byte 18 (and 490).

The stage has ONE colour and ONE dash for the band, so the band maps only when BOTH band curves
say the same (a colour set on one band line alone, as the specimen does, maps nothing: the stage
would colour both). A value equal to Origin's default (scatter ``#1a6fdf``, reference line
``#f14040``, bands black, every dash ``shortdash``) is NOT mapped: the figure keeps the stage's
own look, a plainer figure than Origin's but never a wrong one (the Pareto's rule, F-320). Pure
library: curve dicts in, the look fields of ``qq`` out.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

__all__ = ["qq_looks"]

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_DEFAULT_COLOR = {"pointColor": "#1a6fdf", "lineColor": "#f14040", "bandColor": "#000000"}
_DEFAULT_DASH = "shortdash"  # PlotLineStyle 5: a new page's (control)
_DASHES = frozenset(
    {"solid", "dashed", "dotted", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"}
)


def _color(curves: Sequence[dict[str, Any]]) -> str | None:
    """The one colour every curve of ``curves`` states, lower case, or None."""
    found = {str(c.get("color", "")).lower() for c in curves}
    return next(iter(found)) if len(found) == 1 and _HEX.match(next(iter(found))) else None


def _dash(curves: Sequence[dict[str, Any]]) -> str | None:
    found = {c.get("lineStyle") for c in curves}
    return next(iter(found)) if len(found) == 1 and next(iter(found)) in _DASHES else None


def qq_looks(curves: Sequence[dict[str, Any]]) -> dict[str, str]:
    """``{pointColor, lineColor, bandColor, lineDash, bandDash}`` for the four curves, only the
    proven non-default ones (module docstring)."""
    if len(curves) != 4:
        return {}
    points, line, bands = curves[:1], curves[1:2], curves[2:]
    out: dict[str, str] = {}
    for key, group in (("pointColor", points), ("lineColor", line), ("bandColor", bands)):
        color = _color(group)
        if color and color != _DEFAULT_COLOR[key]:
            out[key] = color
    for key, group in (("lineDash", line), ("bandDash", bands)):
        dash = _dash(group)
        if dash and dash != _DEFAULT_DASH:
            out[key] = dash
    return out

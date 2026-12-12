"""The bar and line colours of an Origin Pareto page (F-320 to F-324, closing F-246).

``plot_paretoraw`` builds a page of two layers: layer 1 draws the bars, layer 2 the cumulative
line (``opju_pareto``). Both colours sit in the layers' own records as 3 RGB bytes, proven on the
2026b Pareto specimens where only that property changed (the ``Fill/FillColor`` and line colour
steps of ``oracle.json``; the picture is ``specimen.png``), with a negative control:

* **bar fill (F-321).** ``85 05 <RR GG BB> 01 fa 80`` twice in layer 1's record; the SECOND
  holds the fill: ``bar_red`` changes only it (``1a 6f df`` to ``dc 1e 1e``, which Origin reads
  back as the fill ``0x011e1edc``, blue-green-red with the ``01`` flag), the first stays.
* **line colour (F-322).** ``8e 01 0a 9e 04 <RR GG BB> 01 81 03`` twice in layer 2's record; the
  SECOND holds the line: ``line_red`` (``dc 1e 1e``) and ``line_blue`` (``1e 3c dc``) change only
  it, at the same offset.
* **no colour set (F-323).** A Pareto left alone stores Origin's own defaults in the same places
  (``1a 6f df`` and ``f1 40 40``; ``default`` and ``default_applied`` agree). A default says the
  user chose nothing, so it is NOT mapped: the Stat Pareto keeps its theme colour. A colour that
  differs is the user's and is mapped.

Each window must hold exactly two matches and the page exactly two layer anchors, or nothing is
read (fail closed: a plainer figure, never a wrong colour). Pure library: bytes and figures in,
figures out.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.io.origin_project.figure_geometry import opju_anchor_has_length_prefix
from quantized.io.origin_project.opju_page_titles import page_span

__all__ = ["BAR_COLOR", "LINE_COLOR", "apply_pareto_colors", "pareto_colors"]

# figure fields: the bars' fill and the line, ``#rrggbb``, when not Origin's default
BAR_COLOR = "pareto_bar_color"
LINE_COLOR = "pareto_line_color"  # figure field: the cumulative line's colour, likewise

_BAR = re.compile(rb"\x85\x05(...)\x01\xfa\x80", re.DOTALL)
_LINE = re.compile(rb"\x8e\x01\x0a\x9e\x04(...)\x01\x81\x03", re.DOTALL)
_DEFAULT_BAR = bytes.fromhex("1a6fdf")
_DEFAULT_LINE = bytes.fromhex("f14040")
_ANCHORS = (bytes.fromhex("0300001f"), bytes.fromhex("0300005f"))


def _anchors(b: bytes) -> list[int]:
    """Every layer anchor of the stream, in file order (a stray match has no length prefix)."""
    found: list[int] = []
    for a in _ANCHORS:
        at = b.find(a)
        while at >= 0:
            if opju_anchor_has_length_prefix(b, at):
                found.append(at)
            at = b.find(a, at + 1)
    return sorted(found)


def _second(pattern: re.Pattern[bytes], b: bytes, lo: int, hi: int, default: bytes) -> str | None:
    """The colour of the second of exactly two matches in ``b[lo:hi]``, ``None`` when it is the
    default or the window does not hold exactly two."""
    hits = [m.group(1) for m in pattern.finditer(b, lo, hi)]
    if len(hits) != 2 or hits[1] == default:
        return None
    return f"#{hits[1].hex()}"


def pareto_colors(b: bytes, name: str) -> dict[str, str]:
    """``{pareto_bar_color?, pareto_line_color?}`` of the two-layer page ``name``."""
    span = page_span(b, name)
    if span is None:
        return {}
    anchors = _anchors(b)
    own = [a for a in anchors if span[0] <= a < span[1]]
    if len(own) != 2:
        return {}
    after = [a for a in anchors if a > own[1]]
    end = after[0] if after else len(b)
    out: dict[str, str] = {}
    bar = _second(_BAR, b, own[0], own[1], _DEFAULT_BAR)
    line = _second(_LINE, b, own[1], end, _DEFAULT_LINE)
    if bar:
        out[BAR_COLOR] = bar
    if line:
        out[LINE_COLOR] = line
    return out


def apply_pareto_colors(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with the colours of each Pareto-tagged figure's page added."""
    out: list[dict[str, Any]] = []
    for f in figs:
        tagged = any(c.get("plotType") == "pareto" for c in f.get("curves") or [])
        if f.get("pareto_centre_line"):  # an older ParetoBin page: per-bar fills (F-920)
            tagged = False
        name = str(f.get("name") or "")
        out.append({**f, **pareto_colors(b, name)} if tagged and name else f)
    return out

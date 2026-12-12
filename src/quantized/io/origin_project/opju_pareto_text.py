"""The text sizes of an Origin Pareto page, in points of the page (F-995; the sizes F-904 located).

A ``plot_paretoraw`` page holds two layers: layer 1 the bars (left axis, the plot title), layer 2
the cumulative line (right axis). Each size sits where Origin's own COM read-back says it does
(specimens ``pareto_text``, one size moved per variant, Origin 2026b):

* **tick numbers** - byte 21 (u16) of a layer's SIDE records, the 519-byte axis records of the
  window (twelve of them, F-871): record 2 the bottom labels, record 8 the left, record 10 the
  right. Layer 1's sides carry the id ``f7 ff`` and layer 2's ``00 00``; the position is what
  tells a side from an axis record (an axis record holds 244 there), so the reader keys on the
  twelve-record shape, the position and a size of 4 to 200.
* **axis titles** - the ``YL`` (left, layer 1) and ``YR`` (right, layer 2) text objects: u16 at
  byte 4 of the 111-byte body (``opju_text_records``, ``TextRecord.font``); a hidden object's
  size is never read (it moves with its own COM property and nothing draws it).
* **the plot title** - the ``_PTITLE`` object, whose name is not an identifier
  (``opju_text_records`` skips it): the same 111-byte body, found as the first run-length block
  after the name, u16 at byte 4.

Every reader is strict: nothing is read from a page that is not two layers, a layer that does not
hold exactly one visible object of the name, a window with another count of axis records or a
size outside 4 to 200. The result is ``{}`` rather than a guess.

What the stage does with them is decided in ``frontend/src/lib/originStatText.ts``. Pure library:
bytes in, numbers out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_pareto_colors import _anchors
from quantized.io.origin_project.opju_stat_labels import _AXIS_HEAD, _AXIS_LEN
from quantized.io.origin_project.opju_text_records import text_records

__all__ = ["TEXT_PT", "apply_pareto_text", "pareto_text_pt"]

TEXT_PT = (
    "pareto_text_pt"  # figure field: {tick, tick_x, tick_y2, axis_title, right_title, plot_title}
)
_RECORDS = 12
_SIDES = {"tick_x": 2, "tick": 8, "tick_y2": 10}  # layer 1's bottom / left, layer 2's right
_MIN_PT, _MAX_PT = 4, 200
_PTITLE = b"_PTITLE"
_BODY = 111
_REACH = 24  # bytes between the plot title's name and its body block


def _sides(b: bytes, lo: int, hi: int) -> list[int] | None:
    """Byte 21 (u16) of each of the twelve axis records of ``b[lo:hi]``, ``None`` otherwise."""
    sizes: list[int] = []
    for m in _AXIS_HEAD.finditer(b, lo, hi):
        e = rle_expand(b, m.start() + 2, m.group(1)[0], 4096)
        if e is not None and len(e) == _AXIS_LEN and e[6] == 0x0B:
            sizes.append(e[21] | e[22] << 8)
    return sizes if len(sizes) == _RECORDS else None


def _visible_font(b: bytes, lo: int, hi: int, name: str) -> int | None:
    """The size of the ONE visible text object ``name`` of the window, else ``None``."""
    seen = [r for r in text_records(b, lo, hi) if r.name == name and not r.hidden]
    if len(seen) != 1 or not _MIN_PT <= seen[0].font <= _MAX_PT:
        return None
    return seen[0].font


def _plot_title(b: bytes, lo: int, hi: int) -> int | None:
    """The plot title's size: u16 at byte 4 of the run-length block after ONE ``_PTITLE`` name."""
    at = _name_hits(b, lo, hi)
    if len(at) != 1:
        return None
    start = at[0] + len(_PTITLE)
    for d in range(_REACH):
        p = start + d
        if p + 2 >= hi or b[p] != 0x80:
            continue
        q, clen = p + 1, b[p + 1] & 0x7F
        if b[p + 1] & 0x80:
            clen |= b[p + 2] << 7
            q = p + 3
        else:
            q = p + 2
        body = rle_expand(b, q, clen, 4096) if 4 <= clen <= 400 else None
        if body is not None and len(body) == _BODY:
            pt = body[4] | body[5] << 8
            return pt if _MIN_PT <= pt <= _MAX_PT else None
    return None


def _name_hits(b: bytes, lo: int, hi: int) -> list[int]:
    out: list[int] = []
    i = b.find(_PTITLE, lo, hi)
    while i >= 0:
        out.append(i)
        i = b.find(_PTITLE, i + 1, hi)
    return out


def pareto_text_pt(b: bytes, name: str) -> dict[str, int]:
    """The proven text sizes of the two-layer page ``name`` (module docstring), ``{}`` if none."""
    span = page_span(b, name)
    if span is None:
        return {}
    anchors = _anchors(b)
    own = [a for a in anchors if span[0] <= a < span[1]]
    if len(own) != 2:
        return {}
    after = [a for a in anchors if a > own[1]]
    end = after[0] if after else len(b)
    out: dict[str, int] = {}
    one, two = _sides(b, own[0], own[1]), _sides(b, own[1], end)
    for key, idx in _SIDES.items():
        src = two if key == "tick_y2" else one
        if src is not None and _MIN_PT <= src[idx] <= _MAX_PT:
            out[key] = src[idx]
    for key, lo, hi, obj in (
        ("axis_title", own[0], own[1], "YL"),
        ("right_title", own[1], end, "YR"),
    ):
        if (pt := _visible_font(b, lo, hi, obj)) is not None:
            out[key] = pt
    if (pt := _plot_title(b, own[0], own[1])) is not None:
        out["plot_title"] = pt
    return out


def apply_pareto_text(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with the text sizes of each Pareto-tagged figure's page added."""
    out: list[dict[str, Any]] = []
    for f in figs:
        tagged = any(c.get("plotType") == "pareto" for c in f.get("curves") or [])
        name = str(f.get("name") or "")
        sizes = pareto_text_pt(b, name) if tagged and name else {}
        out.append({**f, TEXT_PT: sizes} if sizes else f)
    return out

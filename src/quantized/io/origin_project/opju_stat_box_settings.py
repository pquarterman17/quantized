"""A box page's own box settings, read from the layer's node block (F-600 to F-609).

Origin keeps a box plot's whisker rule, box range, outliers and mean marker in the layer's
``Histogram`` node (``Histogram/BoxChart``, ``Histogram/Percentile``), and the box quantile rule on
each plot (``Computation/Interpolate``). All were found by Origin-built specimens with ONE setting
changed (COM read-back of the node, saved, compared after unpacking) and are read here by ANCHOR,
never by offset: the node block is a sparse token stream whose earlier fields change its length, so
a fixed distance from its head (``0a f4 01 01 02 a0 0f 15 00``) holds on a third of the corpus only.

* ``WhiskerRange`` (0 none, 1 to 3 percentiles, 4 SD, 5 SE, 6 coefficient x IQR, 7 min to max) and
  ``BoxRange`` (2 = 25 to 75 percent) are the two plain bytes in ``12 02 <wr> <br> 00``, in the 130
  bytes before the head.
* ``Outliers`` is bit ``0x40`` and ``BoxType`` bits ``0x24`` of the byte ``<v>`` in ``20 00 <4e|48>
  <v> <w>`` (spec: ``v`` 0x02 plain box, ``|0x04`` type 2 box over dots, ``|0x24`` type 3 or 4, told
  by bit ``0x10`` of ``w``; type 1 dots only sets ``0x08`` of ``w``); a type that changes the shape
  (5) leaves no anchor and reads nothing.
* ``WhiskerCoeff`` 1.5 / 1 is the byte after ``15`` in ``15 <f8|f0> 20 00`` (or ``24 f8 3f``); a
  shape without those bytes reads nothing, so a coefficient of 1 can stay unread.
* ``EnableMean`` is bit ``0x04`` of the byte before ``12 03`` after the head (the enable bits: min
  ``0x01``, 1 % ``0x02``, mean ``0x04``, 99 % ``0x08``, max ``0x10``, median ``0x40``, one specimen
  each). Only ``mean on`` is ever claimed. The all-on ``0x1f`` is NOT trusted: the anchor reads it
  on layers whose truth is 31 and on layers whose truth is 0 (the enable byte was elided and another
  field stands there), and ``0x20`` read 0 once, so those read nothing.
* The quantile rule is plot record chunk ``51`` byte 93 = ``16 * (Interpolate + 1)``: ``0`` is
  Origin's default (``-1``), which draws EDF-with-averaging quartiles (specimen picture), not the
  linear rule the app uses.

Everything is read strictly and only on a page with exactly one node block; a value outside the
proven set reads nothing. Pure library: bytes in, values out.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_labels import _plot_chunks

__all__ = [
    "BOX_NODE_HEAD",
    "WHISKER_DIFFERS",
    "WHISKER_NAMES",
    "apply_stat_box_settings",
    "box_settings",
]

#: Figure-level fidelity note: Origin's whiskers are not the 1.5 x IQR rule the app draws.
WHISKER_DIFFERS = "box_whisker_rule_differs"

BOX_NODE_HEAD = bytes.fromhex("0af4010102a00f1500")
#: ``BOXCHARTWHISKERTYPE`` (OC_const.h); only the proven members
WHISKER_NAMES = {0: "none", 4: "sd", 5: "se", 6: "iqr", 7: "range"}
_BEFORE, _AFTER = 130, 400
_WR_BR = re.compile(rb"\x12\x02([\x00-\x0b])([\x00-\x05])\x00")
_FLAGS = re.compile(rb"\x20\x00[\x48\x4e]([\x00-\xff])([\x00-\xff])", re.DOTALL)
_COEFF = re.compile(rb"(?:\x15([\xf0\xf8])|\x24(\xf8)\x3f)\x20\x00[\x48\x4e]")
_ENABLE = re.compile(rb"([\x00-\x7f])\x12\x03")
# min, 1 %, mean, 99 %, max, median (one specimen each); 0x20 and the all-on 0x1F stay unread
_ENABLE_BITS = 0x5F
_INTERPOLATE_BYTE = 93
_OUTLIERS, _TYPE_BITS, _TYPE_5 = 0x40, 0x24, 0x04


def _box_type(v: int, w: int) -> int:
    kind = v & _TYPE_BITS
    if kind == 0:
        return 1 if w & 0x08 else 0
    if kind == _TYPE_5:
        return 2
    return 4 if w & 0x10 else 3


def _one(pattern: re.Pattern[bytes], window: bytes) -> re.Match[bytes] | None:
    found = list(pattern.finditer(window))
    return found[0] if len(found) == 1 else None


def box_settings(region: bytes, n_plots: int) -> dict[str, Any] | None:
    """The box settings of the page whose bytes are ``region`` (exactly one node block, ``n_plots``
    curves), or ``None``. Keys are present only when proven: ``whisker`` (a ``WHISKER_NAMES`` key),
    ``box_range``, ``outliers`` (bool), ``box_type``, ``whisker_coeff``, ``mean`` (bool) and
    ``quantile`` (``"default"``)."""
    heads = [m.start() for m in re.finditer(re.escape(BOX_NODE_HEAD), region)]
    if len(heads) != 1:
        return None
    h = heads[0]
    before = region[max(0, h - _BEFORE) : h]
    after = region[h + len(BOX_NODE_HEAD) : h + _AFTER]
    out: dict[str, Any] = {}
    wb = _one(_WR_BR, before)
    if wb is not None:
        out["whisker"], out["box_range"] = wb.group(1)[0], wb.group(2)[0]
    fl = _one(_FLAGS, before)
    if fl is not None:
        v, w = fl.group(1)[0], fl.group(2)[0]
        out["outliers"] = bool(v & _OUTLIERS)
        out["box_type"] = _box_type(v, w)
    cf = _one(_COEFF, before)
    if cf is not None:
        out["whisker_coeff"] = 1.5 if (cf.group(1) or cf.group(2)) == b"\xf8" else 1.0
    en = _one(_ENABLE, after)
    if en is not None:
        v = en.group(1)[0]
        if v & ~_ENABLE_BITS == 0 and v != 0x1F and v & 0x04:
            out["mean"] = True
    chunks = _plot_chunks(region)
    if len(chunks) == n_plots and n_plots >= 1 and all(len(c) > _INTERPOLATE_BYTE for c in chunks):
        if all(c[_INTERPOLATE_BYTE] == 0 for c in chunks):
            out["quantile"] = "default"
    return out or None


def apply_stat_box_settings(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with ``stat_box`` (``box_settings``) on every single-figure BOX page whose node
    block reads, and the note ``WHISKER_DIFFERS`` when the page's whisker rule is proven to be
    anything but 1.5 x IQR. Violin and strip pages and every other figure come back as they were."""
    count: dict[str, int] = {}
    for f in figs:
        count[str(f.get("name") or "")] = count.get(str(f.get("name") or ""), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        if not name or count[name] != 1 or {c.get("plotType") for c in curves} != {"box"}:
            out.append(fig)
            continue
        span = page_span(b, name)
        got = box_settings(b[span[0] : span[1]], len(curves)) if span else None
        if got is None:
            out.append(fig)
            continue
        patch: dict[str, Any] = {"stat_box": got}
        differs = got.get("whisker", 6) != 6 or got.get("whisker_coeff", 1.5) != 1.5
        if differs or got.get("box_range", 2) != 2:
            patch[WHISKER_DIFFERS] = True
        out.append({**fig, **patch})
    return out

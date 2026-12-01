"""The ``.opju`` waterfall page's X / Y offsets (ledger F-222), decode only.

Origin's Waterfall template stores its offsets (format-tree nodes
``Page/Layers/All/Waterfall/XOffset`` / ``YOffset``, percent) as ONE text field
of the layer's attribute stream: a length byte, then ``"<x>,<y>"`` with two
decimals, after the fixed lead ``92 02 14 00 00 80 0f``. The field reads
``-31.97,-89.77`` on Origin's default and tracks each edit exactly
(``-10.00,-89.77``, ``-20.00,-89.77``, ``-31.97,-40.00``, ``-31.97,-60.00``);
the ``ShowHidden`` and ``InPlaneZAxisTitle`` variants leave it alone (NEG).
Neither offset is stored as a number anywhere else (no f64 / f32 of either value).

Nothing draws from it yet, on purpose. Origin draws this page as a 3-D
perspective box with a Z axis, whose tick labels are the first curve's; the
app's 2-D waterfall (``waterfall`` / ``waterfallDx``) would put different
values on its axes. From the one four-curve specimen set the step per curve is
``offset / 4`` percent of the axis span (X: 106 px of a 115.5 px/unit axis at
-31.97 %, 33 px at -10 %), which cannot tell ``offset / n`` from a constant, so
the unit is not proven for any other curve count. No real-corpus file carries
the field (0 of 359 ``.opju``), so no import changes.
"""

from __future__ import annotations

import re

__all__ = ["waterfall_offsets"]

_LEAD = b"\x92\x02\x14\x00\x00\x80\x0f"
_FIELD = re.compile(re.escape(_LEAD) + rb"([\x08-\x20])(-?\d+\.\d\d),(-?\d+\.\d\d)", re.DOTALL)


def waterfall_offsets(b: bytes) -> tuple[float, float] | None:
    """``(x_percent, y_percent)`` of the one waterfall offset field of ``b``,
    or ``None`` when there is none, more than one, or its length byte is wrong."""
    hits = [m for m in _FIELD.finditer(b) if m.group(1)[0] == len(m.group(2)) + 1 + len(m.group(3))]
    if len(hits) != 1:
        return None
    return float(hits[0].group(2)), float(hits[0].group(3))

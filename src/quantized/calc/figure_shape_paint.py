"""One rule for the colours of a closed drawn shape (rectangle, ellipse), shared by the
screen (``lib/uplotShapes.ts``, ``shapeFillAlpha``) and export (``figure_shapes``), pinned
by ``tests/fixtures/wire/shape_fill.json``.

A shape has ONE opacity knob (``opacity``) that scales fill AND stroke, and a fill colour
that may carry its OWN alpha (an Origin shape with no fill is ``#00000000``). The effective
alpha of each is ``own alpha * opacity``. matplotlib's ``alpha=`` keyword REPLACES a colour's
own alpha, so passing ``alpha=opacity`` with ``facecolor="#00000000"`` painted the "no fill"
ellipse of SOP_meas ``Graph54`` solid black on every export (pass 30 W2). Here the alpha is
multiplied into an RGBA tuple instead, and ``alpha=`` is never passed.

A fill that is absent takes the stroke colour (the screen's default). "none", "transparent",
"" and any colour whose own alpha is 0 draw no fill. Pure layer.
"""

from __future__ import annotations

import math
from typing import Any

from matplotlib.colors import to_rgba

__all__ = ["parse_css_color", "shape_paint"]

_MAX_COLOR = 64  # no colour is longer; the value comes from a request
_NO_PAINT = {"", "none", "transparent"}


def parse_css_color(value: str) -> tuple[float, float, float, float]:
    """RGBA of a colour as the canvas reads it: matplotlib's names and hex (``#rrggbb[aa]``)
    plus CSS ``rgb()`` / ``rgba()``. Raises ``ValueError`` for anything else."""
    text = value.strip()
    if text.lower() in _NO_PAINT:
        return (0.0, 0.0, 0.0, 0.0)
    if len(text) > _MAX_COLOR:
        raise ValueError("not a colour: too long")
    name, paren, rest = text.partition("(")
    if paren and name.lower() in ("rgb", "rgba") and rest.endswith(")"):
        parts = rest[:-1].replace(",", " ").replace("/", " ").split()
        if len(parts) not in (3, 4):
            raise ValueError(f"not a colour: {value!r}")
        rgb = [
            min(max(float(p[:-1]) * 2.55 if p.endswith("%") else float(p), 0.0), 255.0) / 255.0
            for p in parts[:3]
        ]
        a = 1.0
        if len(parts) == 4:
            a = float(parts[3][:-1]) / 100.0 if parts[3].endswith("%") else float(parts[3])
        if any(math.isnan(v) for v in (*rgb, a)):
            raise ValueError(f"not a colour: {value!r}")
        return (rgb[0], rgb[1], rgb[2], min(max(a, 0.0), 1.0))
    return to_rgba(text)


def shape_paint(
    stroke: str, fill: Any, opacity: float
) -> tuple[tuple[float, float, float, float], tuple[float, float, float, float] | None]:
    """``(edge RGBA, face RGBA or None)`` of a closed shape at whole-shape ``opacity``.
    ``None`` means no fill at all."""
    edge = parse_css_color(stroke)
    face = parse_css_color(fill) if isinstance(fill, str) else edge
    edge_rgba = (edge[0], edge[1], edge[2], edge[3] * opacity)
    face_rgba = (face[0], face[1], face[2], face[3] * opacity)
    return edge_rgba, (face_rgba if face[3] > 0 else None)

"""What Origin DRAWS for a symbol, from its own read-back (``curve_style_oracle``): the half of
``curve_style_compare`` that judges the symbol's body, its colour and its edge thickness.

The rules are Origin's own pictures of the ``symbol_fill`` specimens (ledger F-1800, F-1801;
``docs/origin_re/symbol_fill_2026-12.md``), written here apart from the decoder so that the
decoder is judged against the read-back, not against itself.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.curve_style_color import ocolor_to_rgb
from quantized.io.origin_project.curve_style_look import INTERIOR_FILL
from quantized.io.origin_project.curve_style_symbol import HAIRLINE_PT

SYM_KEY = "/Page/Layers/All/Curves/All/Symbol/Interior"
FILL_KEY = "/Global/SymbolFillColor"
EDGE_WIDTH_KEY = "/Page/Layers/All/Curves/All/Symbol/EdgeWidth"
SPHERE = 20


def tree_color(raw: str | None) -> str | None:
    """A format-tree colour (0-based palette index, or ``0x01RRGGBB`` direct) as ``#RRGGBB``;
    ``None`` for auto (-9), absent or junk."""
    try:
        v = int(float(raw)) if raw is not None else None
    except ValueError:
        return None
    if v is None or v < 0 or v > 0x01FFFFFF:
        return None
    return ocolor_to_rgb(v if v >> 24 else v + 1)


def _leaf(plot: dict[str, Any], key: str) -> int | None:
    try:
        return int(float(plot.get("tree", {}).get(key)))
    except (TypeError, ValueError):
        return None


def symbol_body(plot: dict[str, Any]) -> tuple[str | None, str | None]:
    """``(markerFill, markerFillColor)`` Origin draws (F-1800, the ``symbol_fill`` specimens): a
    solid symbol is its edge colour, an open or dot-centre one shows its fill colour (automatic =
    white, None = no body), a hollow one no body; the sphere ignores the interior."""
    interior = _leaf(plot, SYM_KEY)
    if interior is None:
        return None, None
    if int(plot.get("get_kind") or 0) == SPHERE and interior in (1, 2, 3):
        return "solid", None
    if interior in INTERIOR_FILL:
        return INTERIOR_FILL[interior], None
    if interior not in (1, 2):
        return None, None
    fill = _leaf(plot, FILL_KEY)
    if fill == -9:
        return "solid", "#FFFFFF"
    rgb = tree_color(str(fill)) if fill is not None and fill != -4 else None
    return ("solid", rgb) if rgb else ("hollow", None)


def fill_is_unset(plot: dict[str, Any]) -> bool:
    """The symbol's fill colour is automatic (-9) or None (-4): a solid body is then the edge colour
    (F-542); with a fill colour of its own the importer claims nothing for a solid body."""
    return _leaf(plot, FILL_KEY) in (-9, -4)


def edge_width(
    plot: dict[str, Any], fill: str | None, face: str | None, inside: str | None
) -> float | None:
    """The symbol's edge thickness in points where it is seen: ``size * N / 200`` (N is not 255),
    never below the hairline the importer sends."""
    n, size = _leaf(plot, EDGE_WIDTH_KEY), plot.get("get_size")
    seen = fill == "hollow" or face is not None or inside is not None
    if n is None or n == 255 or n > 100 or not size or not seen:
        return None
    if int(plot.get("get_kind") or 0) == SPHERE:
        return None
    return max(round(float(size) * n / 200.0, 4), HAIRLINE_PT)

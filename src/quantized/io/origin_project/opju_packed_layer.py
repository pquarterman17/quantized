"""A layer whose curve tokens sit in an LZ4 ``_SEPD`` attachment, read from the unpacked page.

The ``FitLine`` page a fit writes into its report sheet is stored as one LZ4 attachment
(``opju_lz4_objects``, F-583). A curve-token search over the raw file meets such a record only
where LZ4 wrote a literal run, so for some pages it reads compressed bytes and names ids no column
has (35846 to 37385 beside 404 headers in tilapia ``FitLine1`` / ``3`` / ``4`` / ``5``, 8892 beside
5018 in Minis ``FitLine63``): the plots were left as ``column_id_unresolved`` while the decoded
block holds ordinary ids (``7`` = ``Book1!C`` the fitted data, ``54`` = the fit-curve sheet's
``B``). :func:`packed_layer_curves` runs the usual binder on that block (F-916).

Only a layer with no curve at all comes here (``opju_unresolved_columns``): a layer that already
draws is untouched.
"""

from __future__ import annotations

import re
from collections.abc import Mapping

from quantized.io.origin_project.opju_figure_curves import ColumnIdTable, extract_curves_by_id
from quantized.io.origin_project.opju_lz4_objects import unpacked_blocks
from quantized.io.origin_project.opju_memo import last_call
from quantized.io.origin_project.opju_sheet_signals import SheetGates
from quantized.io.origin_project.tree_opju import window_name_at

__all__ = ["packed_layer_curves"]


_HEADER = re.compile(rb"(.)\x00\x00(?=[A-Za-z0-9])", re.DOTALL)
_AFTER_TRAIL = frozenset({0x0C, 0xC1})


def _pages(raw: bytes) -> list[tuple[int, str]]:
    """``(offset, name)`` of each saved page of a decoded attachment: the page header
    ``<namelen+2> 00 00 <name> <trail >= 80> 0c`` (the gates of ``opju_embedded_graphs``)."""
    out = []
    for m in _HEADER.finditer(raw):
        length = m.group(1)[0]
        found = window_name_at(raw, m.end(), length) if length >= 4 else None
        if found is not None and 0 <= found[1] and found[1] + 1 < len(raw):
            if raw[found[1] + 1] in _AFTER_TRAIL:
                out.append((m.start(), found[0]))
    return out


@last_call
def _blocks(b: bytes) -> list[tuple[int, int, bytes]]:
    return unpacked_blocks(b)


def packed_layer_curves(
    b: bytes,
    start: int,
    page: str,
    table: ColumnIdTable,
    off_sheet: Mapping[int, str] | None,
    omitted: list[tuple[int, dict[str, str]]],
    gates: SheetGates | None,
    plots: list[tuple[str, str, str]] | None = None,
) -> list[dict[str, str | float]]:
    """The curves of page ``page`` in the attachment that holds file offset ``start`` (a layer
    anchor), bound through the usual binder on its unpacked bytes; ``[]`` where ``start`` lies in
    no attachment or the attachment holds no page of that name. An attachment holds the fit's
    ``FitLine`` page AND its ``Residual`` page, so the span is the named page's alone (Origin lists
    two plots on ``FitLine1``, the fit and its data, not seven). The name is the figure's: an
    anchor whose page cannot be named binds nothing (Hc2 data ``A6221Lockin5``)."""
    for lo, hi, raw in _blocks(b):
        if lo <= start < hi:
            pages = _pages(raw)
            starts = [s for s, _name in pages] + [len(raw)]
            for i, (at, name) in enumerate(pages):
                if page and name == page:
                    return extract_curves_by_id(
                        raw, at, starts[i + 1], table, off_sheet, omitted, gates, None, plots
                    )
            return []
    return []

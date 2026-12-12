"""The fit pages a project keeps in an LZ4 attachment, opened from the spliced file (F-990).

A fit report's ``FitLine<N>`` page is one ``_SEPD`` attachment (F-583). The figure extraction finds
a layer by its anchor in the stored bytes, and for most such pages the anchor is part of a
compressed run: of the 160 ``FitLine`` layers Origin 2026b lists in the corpus, 144 had no figure
at all (the 16 that did were the pages whose anchor LZ4 wrote as a literal run, F-916, F-940).

:func:`add_packed_fit_pages` runs the whole figure pipeline a second time over the file with its
attachments spliced in (``opju_lz4_objects.unpack_objects``; the readers that unpack a page
themselves, ``opju_packed_*``, read the spliced file as they read the stored one) and takes from
that run only what is proven:

* the page is a ``FitLine<N>`` page of an attachment that holds exactly one layer anchor for it
  (``opju_packed_page.packed_page_window``), and the stored run has no figure of that name;
* it draws at least one curve, and every curve it draws is one the imported books can draw (its
  book, X and Y column exist: ``opju_curve_sheets``);
* its data book is not one the stored run already found inconsistent: a fit page of the stored run
  that was left out as ``x_token_differs`` (the record names another X than the importer binds,
  F-811) marks its book, and the other fit pages on that book are refused. Hc2 data: the 14 stored
  pages and 8 more of ``Book3`` name column ``F`` and Origin 2026b lists none of the 22, while it
  lists all 25 of ``Book2``. This is a proxy, not a decoded rule (booked, F-992): a page is refused
  whole, never drawn without that curve.

Every figure of the stored run is kept exactly as it was (the second run reads titles and legends
of an already-open page differently), so nothing that opened before changes.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any

from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_curve_sheets import _book_columns, _unbound_reason
from quantized.io.origin_project.opju_lz4_objects import object_blocks, unpack_objects
from quantized.io.origin_project.opju_packed_layer import _pages
from quantized.io.origin_project.opju_packed_page import _LAYER_ANCHOR

__all__ = ["add_packed_fit_pages", "packed_fit_pages"]

_PREFIX = "FitLine"


def packed_fit_pages(raw: bytes) -> frozenset[str]:
    """Names of the ``FitLine<N>`` pages that lie in an attachment of ``raw`` with exactly one layer
    anchor on the page (a page with two anchors cannot say which is the figure's)."""
    names: dict[str, int] = {}
    for _lo, _hi, block in object_blocks(raw):
        pages = _pages(block)
        ends = [s for s, _n in pages[1:]] + [len(block)]
        for (at, name), end in zip(pages, ends, strict=True):
            if name.startswith(_PREFIX):
                anchors = len(_LAYER_ANCHOR.findall(block, at, end))
                names[name] = names.get(name, 0) + (1 if anchors == 1 else 2)
    return frozenset(n for n, k in names.items() if k == 1)


def _suspect_books(figs: list[dict[str, Any]]) -> frozenset[str]:
    """Data books of the stored figures' curves left out as ``x_token_differs``."""
    return frozenset(
        str(n.get("book"))
        for f in figs
        for n in f.get("curve_sheet_omitted") or []
        if isinstance(n, dict) and n.get("reason") == "x_token_differs"
    )


def _draws(fig: dict[str, Any], columns: Any, suspect: frozenset[str]) -> bool:
    """At least one curve, every curve one the imported books can draw, none on a suspect book."""
    curves = fig.get("curves") or []
    if any(str(c["book"]).partition("@")[0] in suspect for c in curves):
        return False
    return bool(curves) and not any(_unbound_reason(c, columns) for c in curves)


def add_packed_fit_pages(
    figs: list[dict[str, Any]],
    raw: bytes,
    books: Iterable[DataStruct],
    rerun: Callable[[bytes], list[dict[str, Any]]],
) -> list[dict[str, Any]]:
    """``figs`` plus the proven fit pages the stored run lacks (module docstring); ``rerun`` is the
    figure pipeline over given bytes. ``figs`` itself when the file has no such page."""
    have = {str(f.get("name")) for f in figs}
    wanted = packed_fit_pages(raw) - have
    if not wanted:
        return figs
    columns, suspect = _book_columns(books), _suspect_books(figs)
    found = [f for f in rerun(unpack_objects(raw)) if f.get("name") in wanted]
    counts: dict[str, int] = {}
    for f in found:
        counts[str(f["name"])] = counts.get(str(f["name"]), 0) + 1
    added = [
        f
        for f in found
        if counts[str(f["name"])] == 1 and f.get("layer") == 1 and _draws(f, columns, suspect)
    ]
    return [*figs, *added] if added else figs

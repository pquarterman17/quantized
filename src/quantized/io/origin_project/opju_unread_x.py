"""A curve whose X is a column the importer cannot read (F-485).

A column whose short name ends in a dot (``Wavelength nm.`` -> ``Book_Wavelengthnm.``, ``Abs.``)
had a storage header the dataset-name grammar of ``opju_blocks`` rejected, so the book was imported
WITHOUT it. Since F-511 its data is imported, but the id table still cannot name it. When a curve's
X id (record and designated partner agree) names no column the id table holds and the book owns
such a column, the decoder's structural fallback (the book's first
column) is a wrong X: ``reaction kinetics 500mM.opju``
Graph2 draws six spectra against ``A10_Wavelengthnm.`` (200 to 800 nm, Origin's read-back) while
the fallback drew each column against column ``A`` -- a blank plot at Origin's 215 to 375 axis.
Such a curve is left out as ``x_column_not_imported`` instead.
"""

from __future__ import annotations

import re

from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_memo import last_call

__all__ = ["X_COLUMN_NOT_IMPORTED", "dotted_columns", "dotted_datasets", "has_unread_column"]

X_COLUMN_NOT_IMPORTED = "x_column_not_imported"
_DOTTED = re.compile(r"_[A-Za-z0-9]+\.(?:@\d+)?$")


def dotted_datasets(b: bytes) -> list[str]:
    """Names of the dotted columns of ``b``. Their data is imported (F-511), but the id table cannot
    name them: the column record stores the short name in 11 characters, cut
    (``Wavelengthn``), and ``record_name`` refuses a name that may be cut, so a curve's X id that
    names one resolves to nothing."""
    return [h.name for h in find_headers(b) if _DOTTED.search(h.name)]


@last_call
def dotted_columns(b: bytes) -> dict[str, tuple[str, ...]]:
    """``{book: its dotted column names}`` (without the ``@N`` sheet suffix)."""
    out: dict[str, list[str]] = {}
    for name in dotted_datasets(b):
        book, _, col = name.partition("@")[0].rpartition("_")
        if col not in out.setdefault(book, []):
            out[book].append(col)
    return {k: tuple(v) for k, v in out.items()}


def has_unread_column(book: str, dotted: list[str]) -> bool:
    """Does ``book`` own one of the skipped dotted columns?"""
    return any(name.startswith(f"{book}_") for name in dotted)

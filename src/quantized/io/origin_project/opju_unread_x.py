"""A curve whose X is a column the importer cannot read (F-485).

A column whose short name ends in a dot (``Wavelength nm.`` -> ``Book_Wavelengthnm.``, ``Abs.``)
has a storage header the dataset-name grammar of ``opju_blocks`` rejects, so the book is imported
WITHOUT it. When a curve's X id (record and designated partner agree) names no column the id table
holds and the book owns such a skipped column, the decoder's structural fallback (the book's first
column) is a wrong X: ``reaction kinetics 500mM.opju``
Graph2 draws six spectra against ``A10_Wavelengthnm.`` (200 to 800 nm, Origin's read-back) while
the fallback drew each column against column ``A`` -- a blank plot at Origin's 215 to 375 axis.
Such a curve is left out as ``x_column_not_imported`` instead.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import find_headers

__all__ = ["X_COLUMN_NOT_IMPORTED", "dotted_datasets", "has_unread_column"]

X_COLUMN_NOT_IMPORTED = "x_column_not_imported"


def dotted_datasets(b: bytes) -> list[str]:
    """Names of the dataset headers the reader skips whose column part ends in a dot."""
    unread: list[tuple[str, int]] = []
    find_headers(b, unread)
    return [name for name, _end in unread if name.endswith(".")]


def has_unread_column(book: str, dotted: list[str]) -> bool:
    """Does ``book`` own one of the skipped dotted columns?"""
    return any(name.startswith(f"{book}_") for name in dotted)

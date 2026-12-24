"""An Origin project (``.opj`` / ``.opju``) import's payload (``routes/parsers.py``).

One parse (``read_origin_project_all``), the figures and fidelity manifest, the
date conversion, then the wire shape. ``progress`` (``io/origin_project/
progress.py``) hears each stage so the job queue can show it (``_originjob``);
without one this is exactly the synchronous import.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from quantized.io.origin_dates import convert_project
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.fidelity import with_data_diagnostics
from quantized.io.origin_project.opju_data_only import prune_data_only
from quantized.io.origin_project.progress import ImportProgress, listening, scaled
from quantized.routes._bookcache import book_stamp, cache_project_books
from quantized.routes._bookpayload import (
    _book_payload,
    _book_preview_payload,
    _book_primary_marker,
    _book_source_ref,
    _origin_book_id,
)
from quantized.routes._originfigures import origin_figures_and_fidelity
from quantized.routes._payload import datastruct_payload

__all__ = ["origin_import_payload"]

# Where each stage sits in the whole (measured on a 16 MB / 49-figure .opju: the
# workbook parse ~40% of the time, the figures ~55%, the rest the wire shape).
_BOOKS, _FIGURES, _SHAPE = 0.02, 0.40, 0.92


def origin_import_payload(
    path: Path,
    *,
    full_books: bool = False,
    upload_token: str | None = None,
    progress: ImportProgress | None = None,
) -> dict[str, Any]:
    """The import payload of the Origin project at ``path`` (see
    ``routes/parsers._import_with_books`` for the shape and why)."""
    suffix = path.suffix.lower()
    if progress:
        progress(_BOOKS, "Reading workbooks")
    stamp = book_stamp(path)  # before the read: see _bookcache
    raw = path.read_bytes()
    # the decoder's own passes report as they go (progress.py)
    with listening(scaled(progress, _BOOKS, _FIGURES)):
        ds, all_books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(all_books)
    if progress:
        progress(_FIGURES, "Reading figures")
    # The figures are read from the raw books, then the date columns they plot are
    # converted together with those figures (io/origin_dates.py): one decision.
    figs, fidelity = origin_figures_and_fidelity(
        raw, suffix, books, primary=ds, progress=scaled(progress, _FIGURES, _SHAPE)
    )
    if progress:
        progress(_SHAPE, "Preparing the result")
    books = prune_data_only(books, figs)  # hidden data-only books no curve binds to (F-914)
    dated = convert_project(raw, suffix, ds, books, figs)
    ds, books, figs = dated.primary, dated.books, dated.figures
    if full_books:
        # Byte-for-byte the pre-#38 shape: every book inline, top level
        # unchanged (no metadata slimming — tooling built against the old
        # response, e.g. tools/visual/origin_figures.mjs, gets exactly
        # what it always got).
        payload = datastruct_payload(ds)
        if len(books) > 1:
            payload["books"] = [datastruct_payload(b) for b in books]
    else:
        payload = _book_payload(ds)
        if len(books) > 1:
            primary_id = _origin_book_id(ds)
            payload["books"] = [
                _book_primary_marker(b)
                if _origin_book_id(b) == primary_id
                else _book_payload(b)
                if b.metadata.get("origin_channels_moved")
                else _book_preview_payload(b)
                for b in books
            ]
            payload["book_source"] = _book_source_ref(path, upload_token)
            cache_project_books(path, books, stamp)
    if figs:
        payload["figures"] = figs
    # Data the reader could not import (an undecoded dataset, a matrix
    # book) joins the same manifest the graph omissions are listed in.
    diagnostics = ds.metadata.get("origin_data_diagnostics")
    fidelity = with_data_diagnostics(fidelity, diagnostics)
    if dated.notes:  # a date column left as day numbers is a loss the report names
        fidelity = {**fidelity, "omissions": sorted({*fidelity["omissions"], *dated.notes})}
    payload["origin_fidelity"] = fidelity
    return payload

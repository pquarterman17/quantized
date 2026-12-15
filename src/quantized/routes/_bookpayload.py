"""Wire shapes of an Origin project import's books (``routes/parsers.py``).

Split out of ``parsers.py`` (500-line ceiling): the primary book's slim
payload, the no-data marker for it inside ``books[]``, a non-primary book's
lightweight inventory + preview entry, and the reference a later
``/api/parsers/books/data`` call uses to fetch one book in full.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from quantized.datastruct import DataStruct
from quantized.io.origin_project.preview import decimate_with_alignment
from quantized.routes._payload import datastruct_payload, jsonify

__all__ = [
    "_book_payload",
    "_book_preview_payload",
    "_book_primary_marker",
    "_book_source_ref",
    "_origin_book_id",
]

# Rows kept in a non-primary book's preview (Library sparkline resolution;
# see io/origin_project/preview.decimate_with_alignment).
_PREVIEW_POINTS = 200


def _origin_book_id(ds: DataStruct) -> str:
    return str(ds.metadata.get("origin_book", ""))


# ``origin_worksheet_fidelity`` (the primary ``.opju`` book's full worksheet
# loss report) reaches the client as ``origin_fidelity["worksheet"]``
# instead (``_originfigures``), so it is not sent a second time.
_UNSENT_METADATA = frozenset({"origin_books", "origin_worksheet_fidelity"})


def _slim_metadata(meta: Any) -> dict[str, Any]:
    """Wire-payload metadata, minus ``origin_books`` — the full per-project
    book inventory ``_build_book`` (io/origin_project/opj.py) embeds in
    EVERY book's metadata. Grepped: nothing in routes/calc or the frontend
    reads it back off the wire (``read_origin_books`` callers that DO use it
    go through the pure Python API, untouched by this trim) — it duplicates
    ~10-15 KB per book project-wide, which is material at PNR.opj's 122-book
    scale (~1.4 MB of dead weight). Trimmed only here, at the HTTP boundary."""
    return {k: v for k, v in dict(meta).items() if k not in _UNSENT_METADATA}


def _book_payload(ds: DataStruct) -> dict[str, Any]:
    """``datastruct_payload``, with ``_slim_metadata`` applied."""
    payload = datastruct_payload(ds)
    payload["metadata"] = _slim_metadata(payload["metadata"])
    return payload


def _book_primary_marker(ds: DataStruct) -> dict[str, Any]:
    """The ``books[]`` entry for the book ALREADY returned in full at the
    payload's top level — carries no ``time``/``values``/preview of its own
    (nothing to duplicate): the frontend builds this book's Dataset from the
    top-level payload instead of this entry. ``primary: true`` is its
    discriminant (see ``_book_preview_payload``'s ``lazy: true`` sibling)."""
    return {
        "lazy": False,
        "primary": True,
        "id": _origin_book_id(ds),
        "labels": list(ds.labels),
        "units": list(ds.units),
        "metadata": _slim_metadata(ds.metadata),
        "rows": ds.n_points,
        "cols": ds.n_channels,
    }


def _book_preview_payload(ds: DataStruct) -> dict[str, Any]:
    """A non-primary book's lightweight inventory entry: real labels/units/
    metadata (so the Library folder tree, tags, and book name all resolve
    immediately) plus a downsampled preview time/values series (so a Library
    sparkline renders without the full column data) — never the full
    ``.time``/``.values``. ``lazy: true`` is the frontend's discriminant
    between this shape and a full/primary entry."""
    preview, source_rows = decimate_with_alignment(ds, target_points=_PREVIEW_POINTS)
    return {
        "lazy": True,
        "id": _origin_book_id(ds),
        "labels": list(ds.labels),
        "units": list(ds.units),
        "metadata": _slim_metadata(ds.metadata),
        "rows": ds.n_points,
        "cols": ds.n_channels,
        # Just time/values (not a full datastruct_payload): labels/units/
        # metadata above already describe this book, so nesting a second
        # copy of them under `preview` would double the very weight this
        # entry exists to avoid.
        "preview": {"time": jsonify(preview.time), "values": jsonify(preview.values)},
        # Do the preview's rows correspond one-to-one with the book's rows?
        # FALSE when they do (an untouched or merely padding-TRIMMED preview is a
        # strict prefix), TRUE when the bucketed min/max sampler ran and row r is
        # some arbitrary source row. The frontend needs this to know whether the
        # FULL-length row-indexed metadata sidecars above can be indexed against
        # these numbers (BUG-006 site 9); it cannot infer it, because the trim and
        # the sampling both shorten the data and only one breaks correspondence.
        "preview_sampled": source_rows is not None,
        # ...and WHICH source row each preview row is, when they differ, so a
        # sampled preview's row-indexed sidecars can be read exactly
        # (`sidecar[preview_rows[r]]`) instead of refused outright. Without it the
        # frontend can only decline: a large book's category labels showed
        # formatted numbers until the full book arrived.
        #
        # OMITTED, not sent as an identity map, when the rows already correspond.
        # That keeps every unsampled payload byte-identical to before this field
        # existed — which matters, since this whole entry exists to keep a
        # project's book inventory light. At most `_PREVIEW_POINTS` integers when
        # it IS sent, against a preview that already carries that many time values
        # plus that many rows of every channel.
        **({} if source_rows is None else {"preview_rows": source_rows}),
    }


def _book_source_ref(path: Path, upload_token: str | None) -> dict[str, str]:
    """A stable reference the frontend echoes back to ``/api/parsers/books/data``
    to fetch one lazy book's full data later: an upload token when this import
    came from ``/upload`` (its bytes are staged, not at a caller-visible path),
    else the resolved path ``/import`` already validated."""
    if upload_token is not None:
        return {"kind": "upload", "token": upload_token}
    return {"kind": "path", "path": str(path)}

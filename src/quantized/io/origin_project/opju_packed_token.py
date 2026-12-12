"""A curve token in an LZ4-packed ``_SEPD`` attachment, read from the unpacked bytes (F-811).

An embedded graph (the ``FitLine`` / ``Residual`` page of a fit report) is stored as one LZ4
attachment (``opju_lz4_objects``, F-583). The curve-token search over the raw file meets such a
record only where LZ4 happens to write a literal run, so a pattern search over the span after the
token reads compressed bytes: ``<id> 21 61`` hits there are other columns' ids by chance, and the
X gate (``opju_sheet_signals.newly_proven_reason``) then reports ``x_token_differs`` for a record
whose own X is the one the importer binds (9 pages of the public corpus, F-803).

:func:`unpacked_views` gives the decoded block the token lies in and the spans that stand for the
token's record and its layer there, so the gate reads the record itself.

Pure library: bytes in, spans out.
"""

from __future__ import annotations

import re
from bisect import bisect_right

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN, token_id
from quantized.io.origin_project.opju_lz4_objects import unpacked_blocks
from quantized.io.origin_project.opju_memo import last_call

__all__ = ["token_at", "unpacked_views"]

_Span = tuple[int, int]


@last_call
def _blocks(b: bytes) -> list[tuple[int, int, bytes]]:
    return unpacked_blocks(b)


def unpacked_views(
    b: bytes, cid: int, token_span: _Span, layer_span: _Span
) -> list[tuple[bytes, _Span, _Span]] | None:
    """``(decoded block, record span, layer span)`` for every token of column ``cid`` in the
    ``_SEPD`` block that holds the start of ``token_span``; ``None`` when it is not inside one.

    The record span runs from the token to the next token of the block (the rule of the raw
    search), the layer span is the whole block: an attachment is one saved window. A block that
    holds no token of ``cid`` gives ``[]`` (the caller keeps its raw answer).
    """
    for start, end, raw in _blocks(b):
        # the raw record runs on past the block: only its start counts
        if start <= token_span[0] < end:
            tokens = list(CURVE_TOKEN.finditer(raw))
            starts = [t.start() for t in tokens] + [len(raw)]
            views = []
            for t in tokens:
                if token_id(raw, t) == cid:
                    nxt = starts[bisect_right(starts, t.start())]
                    views.append((raw, (t.end(), nxt), (0, len(raw))))
            return views
    return None


def token_at(b: bytes, m: re.Match[bytes], cid: int) -> tuple[bytes, int]:
    """``(bytes, offset of the token)`` to read a curve token's record from: the unpacked block's
    own token of column ``cid`` where ``m`` lies in a ``_SEPD`` block that holds exactly one (the
    raw bytes of a packed record are half copied, F-583), else ``(b, m.start())``."""
    for start, end, raw in _blocks(b):
        if start <= m.start() < end:
            own = [t.start() for t in CURVE_TOKEN.finditer(raw) if token_id(raw, t) == cid]
            return (raw, own[0]) if len(own) == 1 else (b, m.start())
    return b, m.start()

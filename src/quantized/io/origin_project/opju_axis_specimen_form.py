"""Specimen-form + hybrid Origin ``.opju`` axis-record parsing.

Split from ``opju_axis_real_form.py`` (2026-07-06, the 500-line god-module
guard). Same axis-record domain as the real form: this file owns the
DEFAULT-DIALOG ("specimen") record grammar and the LAST-RESORT hybrid parser,
while ``opju_axis_real_form`` owns the real-corpus token grammar and the
real-form record parser. The two share the low-level value-token readers
(imported below) so a decode stays byte-identical whichever entry point runs.

Three record forms, tried in this order by ``figures_opju``:

1. specimen form (``_parse_specimen_record``) — the default plot-dialog
   layout: literal / tag-compact value tokens around a ``_Y_TRANSITION``
   marker, with an exact ``7b 40``-family X-scale flag;
2. real-corpus form (``opju_axis_real_form._parse_real_record``) — RLE/tagged
   tokens with ``81/80`` separators and geometry-tail scale flags;
3. hybrid (``parse_hybrid_record``) — a specimen skeleton whose spans hold
   real-form value tokens (a plotted-then-``layer.plotN.*``-customized graph).
   Gated behind BOTH 1 and 2 failing, so it can never change a record they
   already decode; fail-closed on any ambiguous span (never a guessed range).

Pure leaf: bytes in → floats out. No fastapi/pydantic/routes imports.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_axis_real_form import (
    _SEP_WIDE,
    _STEP_TAG,
    _TAG_SEARCH_SPAN,
    _Y_TRANSITION,
    _real_fills,
)
from quantized.io.origin_project.opju_axis_tokens import _decode_compact, _decode_raw8

__all__ = ["parse_hybrid_record"]

_RLE_MARKERS = (0xC2, 0xC3)  # run of 5 / 6 repeated bytes (see ``_real_rle``)
# The step tag opens the span's LAST token (``83 02`` + 2 value bytes), so it
# must end where the next field begins: ``_Y_TRANSITION`` after X, an end
# separator after Y. ``83 02`` is also how ANY value with two significant bytes
# encodes when the token before it ended non-zero (a zero-run of 6 + 2
# literals, see ``opju_axis_zero_slot``), so a ``to`` such as 48.0
# (``83 02 48 40``) or 3.0 (``83 02 08 40``) carries it too. Taking the first
# or last ``83 02`` stopped at that ``to`` and read the span one slot early --
# (0, 12) for Origin's (12, 48), (0, -0.5) for (-0.5, 3.0) in
# OriginLab_Battery_Aging_Project (item 65). Shared by the specimen and hybrid
# parsers, which use the same skeleton.
_STEP_LEN = len(_STEP_TAG) + 2


def _x_step(b: bytes, p: int, ytrans: int) -> int | None:
    """Start of the X step token: the ``83 02`` token ending AT ``ytrans``."""
    xstep = ytrans - _STEP_LEN
    return xstep if xstep >= p and b[xstep : xstep + len(_STEP_TAG)] == _STEP_TAG else None


def _y_step(b: bytes, y_start: int) -> int | None:
    """Start of the Y step token: the first ``83 02`` token followed by an end
    separator (the same admitted-flag `_SEP_WIDE` gate the real form uses), so
    a ``to`` shaped like the tag is stepped over, never taken."""
    hi = min(len(b), y_start + _TAG_SEARCH_SPAN)
    q = b.find(_STEP_TAG, y_start, hi)
    while q >= 0:
        if _SEP_WIDE.match(b, q + _STEP_LEN):
            return q
        q = b.find(_STEP_TAG, q + 1, hi)
    return None


def _filler_third_byte_is_tag(b: bytes, tb: int) -> bool:
    """``7b 40`` after the type byte at ``tb`` followed by a value TAG (0x81..0x8f).

    Slice-based so a stream that ends right after ``7b 40`` is simply ``False``
    (an index would raise and drop every figure of the project)."""
    third = b[tb + 3 : tb + 4]
    return b[tb + 1 : tb + 3] == b"{@" and len(third) == 1 and 0x81 <= third[0] <= 0x8F


def _filler(b: bytes, tb: int) -> tuple[bool | None, int] | None:
    """The ``7b 40`` filler after the type byte at ``tb``: ``(x_log, y_start)``.

    ``x_log`` is the exact X-scale flag (``7b 40 01`` linear / ``7b 40 08 01``
    log10), else ``None``; ``y_start = tb + 4`` is where the Y span begins (a
    log X's extra ``08`` is absorbed by the 2-byte tag-skip candidate).

    ``None`` (refuse) when the third filler byte is already the Y span's first
    value TAG: the geometry double carries no X-scale trailer (type byte 02 =
    just ``7b 40``), so the fixed +3 skip would eat the tag. That is a
    real-form record (it decodes there); never guess. Measured against the
    corpus (2026-11-15): 12 anchors have this shape, ``_parse_real_record``
    decodes all 12, and starting the Y span at ``tb + 3`` instead leaves the
    hybrid with ``None`` on all 12 -- its Y span (to the step tag) swallows the
    step token -- so decoding them here would be dead code with no oracle."""
    x_log: bool | None = None
    if b[tb + 1 : tb + 4] == b"\x7b\x40\x01":
        x_log = False
    elif b[tb + 1 : tb + 5] == b"\x7b\x40\x08\x01":
        x_log = True
    if _filler_third_byte_is_tag(b, tb):
        return None
    return x_log, tb + 4


def _value_candidates(b: bytes, pos: int, end: int) -> list[tuple[float, int]]:
    """Every plausible ``(value, bytes_consumed)`` parse starting at ``pos``.

    The bare (no-tag) raw8 shape is rejected when ``pos`` itself starts with a
    byte in the real-form flag-token range ``0x81..0x8f`` (mirroring
    ``_real_bare8``'s identical guard): a genuine specimen-form literal never
    starts there, but a real-form flag token (e.g. ``89 01`` before an
    RLE-compressed value) does, and would otherwise misdecode as a plausible-
    looking bare double -- the false positive that made the rf_* oracle
    quad's linear-X records (whose 8 leading bytes are flag+RLE, not a
    literal) parse via the specimen path with a wrong ``x_from`` and a
    type-byte reading that (unlike the true real-form flag) carries no Y
    information at all."""
    avail = end - pos
    out: list[tuple[float, int]] = []
    if avail >= 8 and not (pos < end and 0x81 <= b[pos] <= 0x8F):
        v = _decode_raw8(b[pos : pos + 8])
        if v is not None:
            out.append((v, 8))
    if pos < end and b[pos] in _RLE_MARKERS:
        # ``c2``/``c3`` opening a token is a run-first RLE marker (``c3 66 02 25
        # 40`` is 10.7), never a 2-byte tag to skip: skipping it read the run's
        # context byte and suffix as a 3-byte compact (``02 25 40`` = 10.5039..).
        # The specimen grammar has no RLE token; the real form decodes it.
        return out
    if avail >= 10:
        v = _decode_raw8(b[pos + 2 : pos + 10])
        if v is not None:
            out.append((v, 10))
    for k in (1, 2, 3):
        if avail >= 2 + k:
            v = _decode_compact(b[pos + 2 : pos + 2 + k])
            if v is not None:
                out.append((v, 2 + k))
    return out


def _parse_pair(b: bytes, pos: int, end: int) -> tuple[float, float] | None:
    """Decode ``(from, to)`` from the byte span ``[pos, end)``, or ``None``.

    Every admissible split (``from`` elided, or ``from``+``to`` both present)
    is tried; accepted only if exactly one split consumes the span exactly with
    two plausible values.
    """
    candidates: set[tuple[float, float]] = set()
    for v, n in _value_candidates(b, pos, end):  # from elided (== 0.0): one token = "to"
        if pos + n == end:
            candidates.add((0.0, v))
    for vf, nf in _value_candidates(b, pos, end):  # from present, then to
        p2 = pos + nf
        for vt, nt in _value_candidates(b, p2, end):
            if p2 + nt == end:
                candidates.add((vf, vt))
    return candidates.pop() if len(candidates) == 1 else None


def _parse_specimen_record(
    b: bytes, p: int
) -> tuple[float, float, float, float, int, bool | None] | None:
    """Specimen-form axis record at anchor payload ``p``:
    ``(xf, xt, yf, yt, type_byte, x_log)``.

    ``x_log`` is the exact X-scale flag inside the "filler" after the type
    byte -- really ``7b 40`` + ``01`` (linear) / ``08 01`` (log10), the same
    field the real form carries; ``None`` keeps the type-byte/heuristic path.
    ``y_start`` stays at the historical +3 skip: a log X's extra ``08`` byte
    is absorbed by ``_parse_pair``'s 2-byte tag-skip candidate."""
    ytrans = b.find(_Y_TRANSITION, p, min(len(b), p + _TAG_SEARCH_SPAN))
    if ytrans < 0:
        return None
    xstep = _x_step(b, p, ytrans)
    if xstep is None:
        return None
    xpair = _parse_pair(b, p, xstep)
    if xpair is None:
        return None
    if ytrans + len(_Y_TRANSITION) >= len(b):  # marker at EOF — no type byte to read
        return None
    tb = ytrans + len(_Y_TRANSITION)
    type_byte = b[tb]
    filler = _filler(b, tb)
    if filler is None:
        return None
    x_log, y_start = filler
    ystep = _y_step(b, y_start)
    if ystep is None:
        return None
    ypair = _parse_pair(b, y_start, ystep)
    if ypair is None:
        return None
    return (*xpair, *ypair, type_byte, x_log)


def parse_hybrid_record(
    b: bytes, p: int
) -> tuple[float, float, float, float, int, bool | None] | None:
    """LAST-RESORT axis record: ``(xf, xt, yf, yt, type_byte, x_log)``.

    Fires ONLY when neither the specimen form nor the real form parsed (§13.2
    #13). Shape: a specimen-form skeleton (``_Y_TRANSITION`` + ``_STEP_TAG``
    markers, ``7b 40``-family X-scale filler) whose X and Y spans hold
    real-corpus RLE/tagged value tokens instead of specimen-form literals --
    what a plotted-then-customized (``layer.plotN.*``) graph writes. Reuses the
    specimen skeleton for span boundaries and the type byte / ``7b 40`` filler
    for the scale flag, but decodes each span with the oracle-validated
    real-form token machinery (``real_form_bare_pair``). Because it is gated
    behind BOTH other parsers failing, it can never change a record they
    already decode. Fail-closed: any span that doesn't yield a unique pair
    returns ``None`` (never a guessed range)."""
    ytrans = b.find(_Y_TRANSITION, p, min(len(b), p + _TAG_SEARCH_SPAN))
    if ytrans < 0 or ytrans + len(_Y_TRANSITION) >= len(b):
        return None
    xstep = _x_step(b, p, ytrans)
    if xstep is None:
        return None
    xpair = real_form_bare_pair(b, p, xstep)
    if xpair is None:
        return None
    tb = ytrans + len(_Y_TRANSITION)
    type_byte = b[tb]
    filler = _filler(b, tb)  # same refusal as the specimen form
    if filler is None:
        return None
    x_log, y_start = filler
    ystep = _y_step(b, y_start)
    if ystep is None:
        return None
    ypair = real_form_bare_pair(b, y_start, ystep)
    if ypair is None:
        return None
    return (*xpair, *ypair, type_byte, x_log)


def real_form_bare_pair(b: bytes, start: int, end: int) -> tuple[float, float] | None:
    """``(from, to)`` from two REAL-FORM value tokens exactly filling
    ``[start, end)`` — the "hybrid" axis record (§13.2 #13): a specimen-form
    skeleton (``_Y_TRANSITION`` marker + ``7b 40`` X-scale filler) whose X/Y
    span nevertheless stores real-corpus RLE/tagged value tokens, produced when
    a plotted graph is later customized (``layer.plotN.*`` edits) instead of
    ranged. An optional 1-2 byte leading flag (``0x81..0x8f``) precedes the
    first value; try each skip and accept only a UNIQUE two-token exact fill
    (fail-closed on ambiguity — never guessed). The tokens themselves are the
    same oracle-validated ``_real_rle``/``_real_tagged`` used by the real form,
    so a hit reproduces Origin's own range (verified: symbol_kinds.opju X span
    ``89 c3 33 03 eb 3f 9a c2 99 02 18 40`` -> (0.85, 6.15), matching COM)."""
    accepted: set[tuple[float, float]] = set()
    for skip in (0, 1, 2):
        if start + skip > end:
            continue
        fills = _real_fills(b, start + skip, end, 2, bare=False)
        pairs = {(f[0], f[1]) for f in fills}
        if len(pairs) == 1:
            accepted |= pairs
    return accepted.pop() if len(accepted) == 1 else None

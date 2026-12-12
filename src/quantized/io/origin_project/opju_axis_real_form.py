"""``.opju`` (CPYUA) real-corpus-form axis record decoding (item 33).

Split out of ``figures_opju.py`` to stay under the repo's 500-line
god-module ceiling; this is purely an extraction, not a new subsystem — see
``figures_opju.py``'s module docstring for the full "Real-corpus form"
narrative (record grammar, value-token encodings) this implements:

```
03 00 00 1f                       layer anchor
[optional flag token]             1-2 bytes, skipped (see below)
[X from] [X to] [X step]          value tokens; ``from`` elided when 0.0
8x <id> <plen> 00 <flag> 01 …     separator (layer geometry; plen VARIES
                                  and is only a search-window hint; 8x =
                                  81 or 80; <flag>: an admitted flag, see
                                  ``opju_axis_real_form._SEP_WIDE``)
[Y from] [Y to] [Y step]          value tokens (tagged/RLE only)
8x <id> <plen> 00 <flag> 01 …     end separator
```

Value tokens: **tagged compact** (``8T nn <nn bytes>``, tag ``0x81..0x8f``,
payload = the double's BE top-``nn`` reversed), **RLE-compressed literal**
(a byte-run inside the 8 LE double bytes collapses to a ``c2``/``c3``
escape — ``c2`` = a run of exactly 5 repeated bytes, ``c3`` = exactly 6; the
byte after the repeated byte is a context/tag byte, skipped, not a count),
and **bare compact** (1-3 significant bytes, no tag, right after a flag
token). The optional X flag token (``89 01``/``89 18``/``97 03``/``91 09`` =
2 bytes; a single ``81..9f`` byte before a run-first RLE value, ``89 c3 ff 02
ef 3f`` = 0.9999999999999999 -- Origin 1.0; absent when the record opens with
a tagged value) is skipped via a deterministic length rule; its semantics stay
undecoded. A LENGTH-HEADED first value (``96 03 <3 bytes>`` / ``97 02 <2
bytes>``, ``tag low nibble + nn == 9``; see ``_real_x_lead``) is one compact
value, never re-split: ``96 03 80 56 40`` is 90, not ``80`` + ``56 40``.

**Y-axis scale flag — solved 2026-07-04** (the rf_* 4-file by-construction
oracle: ``rf_linlin``/``rf_logx``/``rf_logy``/``rf_loglog.opju``, the SAME
single-curve graph with identical custom ranges ``x=[0.2,20]``/
``y=[50,2000]``, differing only in ``layer.x.type``/``layer.y.type``). The
end separator's geometry payload is followed by a fixed 4-byte layer-style
marker ``00 10 10 00``; the 2 bytes immediately before it are an exact Y
lin/log flag -- ``01 00`` linear, ``08 01`` log10 -- independent of the
geometry payload's own (variable) shape/length and of X's own type/encoding
(which shifts the marker's absolute position but never the flag's value or
its relationship to the marker). Validated exact against all 14 real-corpus
anchors (RockingCurve's 3 log-Y layers read ``08 01``; XAS 3 + UnpolPlots 4
+ "Fixed Lambdas SI" 4, all linear-Y, read ``01 00``) -- see
``docs/origin_project_format.md`` §6.2 for the full byte-level trail. This
mirrors the independently-discovered ``.opj`` flag (``figure_layers.py``'s
``_y_scale_flag``, same two byte values, different fixed offset) -- strong
cross-container corroboration that both are real, not coincidental.

**X-axis scale flag — solved 2026-07-06** (the same rf_* oracle, byte-diffed
pairwise: ``rf_logx`` vs ``rf_linlin`` and ``rf_loglog`` vs ``rf_logy`` differ
ONLY in X): the geometry payload between the two separators ENDS with an
X-scale field carrying the very same two byte values as the Y flag --
``01`` = linear, ``08 01`` = log10 -- immediately before the Y span's first
token, with 0-2 trailing ``00`` pad bytes in between (pad count varies with
the Y token encoding; the flag bytes never do). ``_real_x_log_flag`` reads it
by scanning backward from the decoded Y-span start over the ``00`` pads.
Corpus-proof (see ``docs/origin_re/ORIGIN_CONVENTIONS.md`` §6.2): all 9
by-construction specimens read exactly (rf quad, fig_linx/logx/xylog via the
same bytes on the specimen path, ``axis_custom``), the real-corpus log-x
graph ``Fixed Lambdas SI!Graph6`` (2 layers, GT ``layer.x.type=2``, a 3.8x
span the decade heuristic mislabels linear) reads ``08 01``, and every
GT-linear real record (~70 across Hc2/RockingCurve/XAS/UnpolPlots/Fixed
Lambdas) reads ``01`` -- zero false positives. Six Hc2 records end ``02``
instead (an unrecognized value, possibly another scale type): those return
``None`` and keep the decade heuristic -- never guessed. (The ``85 02 f0
3f`` sequence once suspected to be a scale flag is in fact a tagged
``y_from = 1.0``; the real flag sits before the Y span, not inside it.)

**Panel-layer records (``03 00 00 5f`` anchor) + bare-literal Y spans.**
Multi-layer panel/composite windows (Fixed Lambdas SI ``Graph5``/``Graph6``,
RockingCurve/UnpolPlots ``Graph3``) anchor their per-layer records with
``03 00 00 5f`` (= ``1f | 0x40``), not ``1f`` -- same record grammar inside.
Fixed Lambdas' panel layers additionally encode their Y spans as bare 8-byte
LE literals (elsewhere Y is tagged/RLE only), so the Y scan gets a
LAST-RESORT bare retry that is accepted ONLY where `_real_x_log_flag`
authenticates the Y-span start (the exact flag bytes right before it) --
binary noise cannot satisfy both the flag pattern and a unique exact fill,
so previously-decoding records parse byte-identically (retry-only, like
``_SEP_WIDE``).
"""

from __future__ import annotations

import re
from collections.abc import Iterator

from quantized.io.origin_project.opju_axis_scale_flags import (
    _real_x_log_flag,
    _real_y_log_flag,
)
from quantized.io.origin_project.opju_axis_sep_last import SEP_END_02, SEP_LAST_FLAG8
from quantized.io.origin_project.opju_axis_tokens import (
    RUN4,
    _decode_compact,
    _real_bare8,
    _real_rle,
    _real_rle_trailer,
    _real_tagged,
    _real_tagged_lead,
    _real_tagged_trailer,
)
from quantized.io.origin_project.opju_axis_x_block import x_block, y_block
from quantized.io.origin_project.opju_axis_zero_slot import UnprovenSlot, resolve_elided

__all__: list[str] = []  # internal to the .opju figures subsystem; imported by name

# `8x <id> <plen> 00 <flag> 01` separates the X span from the layer-geometry
# payload and the geometry from the Y span. Two lead bytes exist: `81`
# (the original form, every record validated through 2026-07-04) and `80`
# (found 2026-07-05 on Hc2's Graph8/Graph12-family records, always paired
# with a final span token carrying one trailing subfield byte -- see
# `_real_tagged_trailer`). The strict `81` form is always tried first and
# the wide form only as a retry, so previously-decoding records parse
# byte-identically (see `_parse_real_record`).
#
# The 5th separator byte is a FLAG field, not a constant ``00``. Surveyed over
# every layer anchor in the 359-file ``.opju`` corpus (2026-11-14): of the 244
# records that only parse with a free 5th byte, it reads 00 (44), 40 (71),
# 80 (82), c0 (21), 41 (6), 01 (7), 08 (6), 30 (3), 88 (3), 48 (1) -- bit
# combinations (0x40|0x80 = c0, 0x08|0x80 = 88), the signature of flag bits.
# Only values Origin 2026b COM (``layer.x/y.from/to``) CONFIRMS are admitted:
# 00/40/80/88/c0 first (60 records, 23 files, 2026-11-14), then 01/08/30/41/48
# (2026-11-15, 103-file oracle: 7/6/3/6/1 records, all 23 exact to Origin's
# axes, every other corpus record byte-identical, 0 new wrong or phantom).
# Any other value stays unrecovered (fail closed) until an oracle covers it.
_SEP_STRICT = re.compile(rb"\x81..\x00\x00\x01", re.DOTALL)
_SEP_WIDE = re.compile(
    rb"[\x80\x81]..\x00[\x00\x01\x08\x30\x40\x41\x48\x80\x88\xc0]\x01", re.DOTALL
)
# Specimen-form record markers (moved with _parse_specimen_record from
# figures_opju, 2026-07-06).
_Y_TRANSITION = bytes([0x81, 0x04, 0x06, 0x00, 0x00, 0x01, 0xC3, 0x66])
_STEP_TAG = bytes([0x83, 0x02])

_TAG_SEARCH_SPAN = 2_000  # max bytes allowed between an anchor and its separator/marker
# Y may start up to this many bytes past the nominal payload end. 7, not 6:
# the geometry payload runs 11 bytes past `y_lo` when plen=5 (Hc2 Graph1 /
# the Graph3 6-curve family, oracle-verified), which the old 6-byte scan
# missed by exactly one.
_Y_START_SCAN = 7
_LEAD_FLAG = b"\x89\x01"  # one literal byte, the lead of the run-length token that follows
_BARE_TAGGED = 2  # `bare` level: bare literals may open with a tag-range byte (F-990)


def _real_candidates(
    b: bytes, p: int, end: int, bare: int, last: bool = False
) -> list[tuple[float, int]]:
    out: list[tuple[float, int]] = []
    t = _real_tagged(b, p, end)
    if t is not None:
        out.append(t)
    elif (tl := _real_tagged_lead(b, p, end)) is not None:
        out.append(tl)
    run4 = bool(bare & RUN4)
    bare &= ~RUN4
    r = _real_rle(b, p, end, run4)
    if r is not None:
        out.append(r)
    if last:
        tt = _real_tagged_trailer(b, p, end)
        if tt is not None:
            out.append(tt)
        rt = _real_rle_trailer(b, p, end, run4)
        if rt is not None:
            out.append(rt)
    if bare:
        w = _real_bare8(b, p, end, tag_ok=bare == _BARE_TAGGED)
        if w is not None:
            out.append(w)
        if p < end and not (0x81 <= b[p] <= 0x8F):
            for k in (1, 2, 3):  # tag-less compact (seen right after a flag token)
                if p + k <= end:
                    v = _decode_compact(b[p : p + k])
                    if v is not None:
                        out.append((v, k))
    return out


def _real_fills(b: bytes, pos: int, end: int, n: int, bare: int) -> list[tuple[float, ...]]:
    """All ways to place exactly ``n`` value tokens filling ``[pos, end)``.

    The final token position (``n == 1``) additionally admits the
    trailing-subfield tagged form (`_real_tagged_trailer`) — the step slot
    only, so ``from``/``to`` decoding is never affected by it."""
    if n == 0:
        return [()] if pos == end else []
    out: list[tuple[float, ...]] = []
    for v, consumed in _real_candidates(b, pos, end, bare, last=n == 1):
        for rest in _real_fills(b, pos + consumed, end, n - 1, bare):
            out.append((v, *rest))
    return out


def _real_span_pair(
    b: bytes, start: int, end: int, bare: int, lead: float | None = None
) -> tuple[float, float, float | None] | None:
    """``[from, to, step]`` (n=3) else two tokens with one endpoint elided
    (n=2: ``from`` or ``to`` is 0.0, decided by `resolve_elided`), exact-fill;
    accepted only when the fill set at that arity is unique on
    the ``(from, to)`` pair (the historical acceptance rule — §13.2 #8 added
    the STEP as a third returned value: the tick increment, ``None`` when
    the accepted fills disagree on it). ``lead``: a first token already read
    (`_real_x_lead`); ``start`` is then past it, only the rest is enumerated."""
    for n in (3, 2):
        fills = _real_fills(b, start, end, n - (lead is not None), bare)
        if lead is not None:
            fills = [(lead, *f) for f in fills]
        pairs = {(f[0], f[1]) if n == 3 else (0.0, f[0]) for f in fills}
        if len(pairs) == 1:
            fr, to = pairs.pop()
            steps = {f[2] if n == 3 else f[1] for f in fills}
            step = steps.pop() if len(steps) == 1 else None
            if n == 2:  # which endpoint is the elided 0.0 (opju_axis_zero_slot)
                firsts = (
                    [start]
                    if lead is not None
                    else [start + c for _, c in _real_candidates(b, start, end, bare)]
                )
                fr, to = resolve_elided(
                    b, end, to, firsts, lambda q: _real_fills(b, q, end, 1, bare)
                )
            return (fr, to, step)
        if len(pairs) > 1:
            return None  # ambiguous: drop, never guess
    return None


def _real_x_lead(b: bytes, p: int, end: int) -> tuple[float, int] | None:
    """``9T nn <nn bytes>``, ``T + nn == 9`` (corpus: ``96 03``, ``97 02``): the
    X span's first value, ``nn`` bytes of compact payload, delimited by its own
    header instead of left to the span fill (which would split ``80 56 40`` as
    ``80`` + ``56 40``)."""
    if p + 2 > end:
        return None
    tag, nn = b[p], b[p + 1]
    if not (0x90 <= tag <= 0x9F) or (tag & 0x0F) + nn != 9 or not 1 <= nn <= 3:
        return None
    v = _decode_compact(b[p + 2 : p + 2 + nn]) if p + 2 + nn < end else None
    return (v, 2 + nn) if v is not None else None


def _real_x_flag_len(b: bytes, p: int, end: int) -> int:
    """Deterministic length of the optional X flag token (see module docstring):
    0 when the record opens with a tagged value, 1 for a single ``81..9f`` byte
    before a run-first RLE value, else 2 (every other observed flag is 2 bytes)."""
    if _real_tagged(b, p, end) is not None:
        return 0
    if p + 1 < end and 0x81 <= b[p] <= 0x9F and b[p + 1] in (0xC2, 0xC3):
        return 1
    return 2


def _parse_real_record(
    b: bytes, p: int, window_end: int
) -> tuple[float, float, float, float, bool | None, bool | None, float | None, float | None] | None:
    """Real-corpus axis record at anchor payload ``p``:
    ``(xf, xt, yf, yt, x_log, y_log, x_step, y_step)`` -- the last two are
    the tick increments (None when undecoded); ``x_log``/``y_log`` are the exact
    flags from ``_real_x_log_flag``/``_real_y_log_flag`` when isolatable,
    else ``None`` (caller falls back to the decade heuristic).

    Tried with the strict ``81``-lead separator first (every record
    validated through 2026-07-04 parses byte-identically), then retried
    with the wide ``[80|81]`` lead that Hc2's Graph8/Graph12-family records
    need -- a record only ever reaches the wide pass after failing the
    strict one, so the retry can add parses but never change one (same for
    the third, last-byte ``09`` pass: ``opju_axis_sep_last``, and the fourth,
    end-separator ``02`` pass: ``opju_axis_sep_last.SEP_END_02``)."""
    passes = (
        (_SEP_STRICT, None, False),
        (_SEP_WIDE, None, True),
        (SEP_LAST_FLAG8, None, True),
        (_SEP_WIDE, SEP_END_02, True),
    )
    for run4 in (0, RUN4):  # the run-of-4 marker only where nothing else parsed (F-993)
        for sep_re, end_re, every in passes:
            try:
                got = _parse_real_record_sep(
                    b, p, window_end, sep_re, every=every, end_re=end_re, run4=run4
                )
            except UnprovenSlot:
                return None  # a span filled, its zero's slot did not prove out
            if got is not None:
                return got
    return None


def _sep_hits(
    sep_re: re.Pattern[bytes], b: bytes, lo: int, hi: int, *, every: bool
) -> Iterator[re.Match[bytes]]:
    """Separator candidates in ``[lo, hi)``, in order: only the FIRST when not
    ``every`` (the strict pass, byte-identical to its historical single
    ``search``), else every start position (overlapping hits included -- a
    coincidental hit inside a value token must not hide the real separator
    that begins a few bytes later)."""
    pos = lo
    while pos < hi and (m := sep_re.search(b, pos, hi)) is not None:
        yield m
        if not every:
            return
        pos = m.start() + 1


def _parse_real_record_sep(
    b: bytes,
    p: int,
    window_end: int,
    sep_re: re.Pattern[bytes],
    *,
    every: bool = False,
    end_re: re.Pattern[bytes] | None = None,
    run4: int = 0,
) -> tuple[float, float, float, float, bool | None, bool | None, float | None, float | None] | None:
    """One separator-form attempt of `_parse_real_record` (see above); the end
    separator matches ``end_re`` when given (``SEP_END_02``), else ``sep_re``.

    With ``every`` (the wide retry only) each separator candidate is tried in
    order and the first whose record parses FULLY wins: the X span must
    exact-fill up to the first separator and the Y span must exact-fill up to
    the second (the same authentication the strict pass applies). The wide
    pattern admits more byte shapes, so a first hit can be a coincidental
    ``8x ?? ?? 00 40 01`` inside a value token; taking it unconditionally would
    discard the record the real separator makes decodable."""
    hi1 = min(window_end, p + _TAG_SEARCH_SPAN)
    for m1 in _sep_hits(sep_re, b, p, hi1, every=every):
        lead = _real_x_lead(b, p, m1.start())
        x_start = p + (lead[1] if lead else _real_x_flag_len(b, p, m1.start()))
        if x_start >= m1.start():
            continue
        xpair = _real_span_pair(
            b, x_start, m1.start(), bare=1 | run4, lead=lead[0] if lead else None
        )
        sep = m1.start()

        def one_value(q: int, sep: int = sep) -> list[tuple[float, ...]]:
            return _real_fills(b, q, sep, 1, 1 | run4)

        # a block of raw doubles (F-990, F-993): read where the span fill cannot, and recognised
        # beside a fill that read it as a flag and raw tokens, which opens the Y span's raw forms
        blk = x_block(b, p, sep, one_value)
        if xpair is None and blk:
            xpair = blk[:3]
        raw_y = xpair is not None and (
            (blk is not None and xpair[:2] == blk[:2]) or b[p : p + 2] == _LEAD_FLAG  # F-993
        )
        if xpair is None:
            continue
        plen = b[m1.start() + 2]
        y_lo = m1.start() + 6
        hi2 = min(window_end, y_lo + plen + _TAG_SEARCH_SPAN)
        # No second separator at all -> the end is bounded by the nominal
        # geometry length (+200); a PRESENT but non-parsing one is not skipped
        # over in the strict pass.
        seen_m2 = False
        # lazy: the wide pass stops at the first second separator that parses
        for m2 in _sep_hits(end_re or sep_re, b, y_lo + plen, hi2, every=every):
            seen_m2 = True
            got = _real_y_record(b, window_end, y_lo, plen, xpair, m2, raw_y, run4)
            if got is not None:
                return got
        if not seen_m2 and end_re is None:  # the 02 pass needs its end separator
            got = _real_y_record(b, window_end, y_lo, plen, xpair, None, raw_y, run4)
            if got is not None:
                return got
    return None


def _real_y_record(
    b: bytes,
    window_end: int,
    y_lo: int,
    plen: int,
    xpair: tuple[float, float, float | None],
    m2: re.Match[bytes] | None,
    raw_y: bool = False,
    run4: int = 0,
) -> tuple[float, float, float, float, bool | None, bool | None, float | None, float | None] | None:
    """Y half of `_parse_real_record_sep` for one (X span, second separator)."""
    y_hi = m2.start() if m2 else min(window_end, y_lo + plen + 200)
    y_scan_hi = min(y_lo + plen + _Y_START_SCAN, y_hi)
    # plen is a hint only: Y can start inside or a few bytes past the nominal
    # geometry payload, so scan for the first uniquely exact-filling start.
    # Bare 8-byte literals are excluded from the first pass (a mis-aligned
    # scan start could decode plausible junk) and retried last-resort ONLY
    # where the exact X-scale flag authenticates the Y-span start (the
    # Fixed Lambdas panel-layer form -- see the module docstring). In the
    # retry a start pointing AT a ``00`` pad byte is not a candidate: the
    # true span begins at the first non-``00`` after the flag, and letting a
    # bare literal absorb the pads decodes a wrong-but-plausible value
    # (measured: Fixed Lambdas Graph5 layer 2's y_from, -0.0488.. for -0.05).
    # The payload OPENS with its own value token (the layer-geometry double,
    # ``82 03 fc 8c 40`` / ``c3 66 02 7b 40``): the Y span cannot start at or
    # inside it, or an elided ``y_from`` reads that double as ``y_from``.
    # Depends on ``y_hi`` (a token needing more bytes than ``y_hi - y_lo`` is
    # rejected), so it is not hoisted out of the second-separator loop; measured
    # at ~1 call per corpus record, i.e. nothing to save.
    geo_end = min((n for _, n in _real_candidates(b, y_lo, y_hi, bare=run4)), default=0)
    # raw_y (the X span was a block of raw doubles): a last retry lets a raw literal open with a
    # tag-range byte, still only where the exact X-scale flag authenticates the Y start (F-990)
    for level in (0, 1, _BARE_TAGGED) if raw_y else (0, 1):
        for y_start in range(y_lo + geo_end, y_scan_hi):
            if level and (
                (y_start < y_hi and b[y_start] == 0x00)
                or _real_x_log_flag(b, y_lo, y_start) is None
            ):
                continue
            ypair = _real_span_pair(b, y_start, y_hi, bare=level | run4)
            if ypair is not None:
                return _y_result(b, y_lo, y_start, m2, window_end, xpair, ypair)
    if raw_y:  # last: a Y span that is itself a length-headed block (F-993)

        def one_value(q: int) -> list[tuple[float, ...]]:
            return _real_fills(b, q, y_hi, 1, 1 | run4)

        for y_start in range(y_lo + geo_end, y_scan_hi):
            if _real_x_log_flag(b, y_lo, y_start) is None or b[y_start] == 0x00:
                continue
            blk = y_block(b, y_start, y_hi, one_value)
            if blk is not None:
                return _y_result(b, y_lo, y_start, m2, window_end, xpair, blk[:3])
    return None


def _y_result(
    b: bytes,
    y_lo: int,
    y_start: int,
    m2: re.Match[bytes] | None,
    window_end: int,
    xpair: tuple[float, float, float | None],
    ypair: tuple[float, float, float | None],
) -> tuple[float, float, float, float, bool | None, bool | None, float | None, float | None]:
    x_log = _real_x_log_flag(b, y_lo, y_start)
    y_log = _real_y_log_flag(b, m2.start(), window_end) if m2 else None
    return (xpair[0], xpair[1], ypair[0], ypair[1], x_log, y_log, xpair[2], ypair[2])


# Specimen-form + hybrid record parsing now lives in
# ``opju_axis_specimen_form.py`` (2026-07-06, the 500-line guard); it imports
# the value-token readers above. ``_parse_real_record`` here remains the
# real-corpus-form entry point.

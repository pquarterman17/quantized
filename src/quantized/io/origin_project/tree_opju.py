"""``.opju`` (CPYUA) Project Explorer folder tree decode.

Split out of ``tree.py`` (the ``.opj`` decoder) to stay under the module
ceiling; it reuses that module's shared ``_FolderNode`` + ``_flatten``.

SOLVED for both known container sub-versions (4.3811, what OriginPro 2026b
writes, and the older 4.3380 corpus). The CPYUA tail reuses ``.opj``'s
name-block framing but its own everything-else: each folder record is
``<name-block> <attrs/storage> <2*nwin> [00] {window-entry} <2*nsub>
{SEP <16 date bytes> subfolder}``, where a window entry is ``80 01 85 00``
(ordinal 0) or ``80 04 81 <len> <ordinal LE> 80 00`` (ordinal >= 1), and the
0-based window-stream ordinal indexes the windows (Origin writes headers
grouped by folder, so members precede root-level ones). The two versions
differ only in *where* the count sits (4.3811: right after the ``0A 02 75 62
0A`` "ub" attrs; 4.3380: after a ``<OriginStorage/>`` block) and the SEP bytes
(``80 12 8d 10`` / ``80 16 03 00 00 01 8a 10``), so one parser handles both: it
locates the count by scanning for ``0A <2*nwin> [00] <entries>`` validated by a
clean entry run, matches either SEP, and enumerates windows by the ``0A``-framed
page header ``0A [00] 80 <type> <namelen+2> 00 00 <name> <hi>`` — the leading
``0A`` separates a true page header from a dataset-curve record (a graph's
``FitLine``), ``namelen >= 2`` rejects 1-byte coincidental matches, and ``<type>``
is a LEB128-style varint (1 byte below 0x80, else 2) -- a per-window serial that
is consumed for its WIDTH only (its value is not used; it is not stable across
files, but the width must be right or every window past the 127th is
missed). The tree is rebuilt from *preorder + per-folder child count* (a
structural invariant: arbitrary depth, empty folders, duplicate/unicode/spaced
names). Validated byte-exact vs live COM on all 5
corpus files (incl. the 39-book ``Hc2 data`` with report-table windows and
nested folders) plus 11 controlled 4.3811 specimens. Fail-closed: an ordinal
past the window list, an inconsistent child count, or any framing mismatch
returns ``{}`` (flat import). Ordinals are read as 1 byte (>255 windows degrades
to flat); a 4.3380 empty *leaf* folder is recovered only via its introducing
SEP.
"""

from __future__ import annotations

import re
import struct

from quantized.io.origin_project.opju_memo import last_call
from quantized.io.origin_project.tree import _flatten, _FolderNode

__all__ = ["opju_folder_paths", "window_name_at"]

# The subfolder separator precedes every child folder record: 4.3811 uses the
# short form, 4.3380 the long one. Either shape also marks "leaf" when it lands
# immediately after a folder's window entries (see _opju_peek_nsub).
# Positions where a name block can start: ``<u32 size 1..64> 0A`` (the cheap
# part of the framing check; the rest is verified per candidate). Lookahead so
# overlapping candidates are all reported, as the old byte-by-byte walk saw them.
_NAME_BLOCK_CANDIDATE = re.compile(rb"(?=[\x01-\x40]\x00\x00\x00\x0a)")
_OPJU_SEPS = (b"\x80\x12\x8d\x10", b"\x80\x16\x03\x00\x00\x01\x8a\x10")
# Window/page header: 0A [00] 80 <type> <namelen+2> 00 00 <name> <hi-bit byte>.
# The leading 0A is the record framing that tells a true page header apart from
# a dataset-curve record (a graph's "FitLine" fit result lacks it). The name
# span is driven by the <namelen+2> length prefix itself — NOT by a regex
# length window (the old {1,39} bound was a corpus maximum: a >40-char or
# 1-char window name was silently skipped, and a skipped page header doesn't
# just lose that window — every column record inside its span is attributed
# to the PREVIOUS page, i.e. the wrong book; 2026-07-06 genericity audit).
# The name charset + the trailing hi-bit byte remain the validity gates.
# Order = the 0-based ordinal the folder tree references (Origin writes
# headers grouped by folder, depth-first).
#
# ``<type>`` is a LEB128-style varint -- 1 byte below 0x80, else 2 bytes
# ``[80-ff][01-7f]`` -- a per-window serial counting up through the file (0x69
# .. 0x7f, then ``80 01`` .. ``95 01`` across the 359-file corpus). This pattern
# once read it as ONE byte of any value, so every window whose serial passed 127
# (``80 87 01 08 00 00 Graph2``: the ``01`` was taken for the length) was never
# enumerated -- its graph anchors then fell into the PREVIOUS page's span
# (phantom layers) and its columns into the previous page's book.
#
# The continuation byte is ``[01-7f]``, not ``[00-7f]``: a ``00`` continuation
# would encode a value a 1-byte form already covers (non-canonical), and every
# real 2-byte type in the corpus ends ``01`` (680 gated headers; the serial is
# < 16384). Corpus measurement (2026-11-14, 359 files): the enumerated window
# set is identical under ``[00-7f]`` and ``[01-7f]`` (the 7 raw ``[80-ff] 00``
# matches -- Hc2 data, Fig3_e, ... -- are data, rejected by the name/trail
# gates either way), and NO header with a one-byte type >= 0x80 exists (no
# gated match under the old any-byte pattern is lost by the varint reading).
_OPJU_WIN_HEAD_RE = re.compile(
    rb"\x0a\x00?\x80(?:[\x00-\x7f]|[\x80-\xff][\x01-\x7f])(.)\x00\x00", re.DOTALL
)
_OPJU_WIN_NAME_RE = re.compile(rb"[A-Za-z0-9][A-Za-z0-9_-]*\Z")


# Name-field grammar after ``<namelen+2> 00 00``. Surveyed 2026-11-15 over every
# page header in the 359-file ``.opju`` corpus and confirmed against Origin
# 2026b ``%H`` page names (``axis_ranges.json``: 2,187 graph pages, 0 unread):
#
#   SHORT (<= 22 chars, no run):  <name: namelen bytes> <trail >= 80>
#   RUN ESCAPE (one per name):  <literal: namelen bytes> c0 <ch> [<n> <n chars>]
#       <trail 80-bf>.  ``c0 <ch>`` is <ch> x3 (Origin run-length-codes a char
#       repeating three times); the optional literal segment after it is
#       counted WITHOUT the +2.  ``Graph c0 31 8e`` = ``Graph111``;
#       ``Graph1B c0 41 8c`` = ``Graph1BAAA``; ``fig_ c0 43 06 Verror 89`` =
#       ``fig_CCCVerror``; ``D c0 41 01 B 91`` = ``DAAAB``; the 13-char
#       hash-named books ``T0dbde c0 39 04 e9a5 89`` = ``T0dbde999e9a5``.
#       Reading the ``c0`` as the trail truncated the name (``Graph``) or, once
#       the escape sat after the namelen run, hid the page altogether; its
#       anchors then fell into the previous page's span as phantom layers.
#   LONG (23-24 chars; the namelen byte is NOT name length -- 39 and 42 seen --
#       and there is no hi-bit trail): the name is the whole charset run, ended
#       by ``00``.
#
# Any other shape returns ``None`` (fail closed): two escapes in one name and
# an escape followed by anything but a trail have no corpus evidence.
_NAME_CHARS = rb"[A-Za-z0-9_-]"
_NAME_CHAR_RE = re.compile(_NAME_CHARS)
_NAME_SEG_RE = re.compile(_NAME_CHARS + rb"+")
_NAME_RUN_RE = re.compile(rb"[A-Za-z0-9]" + _NAME_CHARS + rb"*")
_RUN_ESCAPE = 0xC0
_LONG_NAME_LEN = (23, 24)


def _window_name(b: bytes, pos: int, length_byte: int) -> str | None:
    """The window name whose name field starts at ``pos`` (just past the
    ``00 00`` of a page header), or ``None`` when no known form validates --
    never a guess (see the grammar note above)."""
    found = window_name_at(b, pos, length_byte)
    return found[0] if found else None


def window_name_at(b: bytes, pos: int, length_byte: int) -> tuple[str, int] | None:
    """``(name, trail)`` for :func:`_window_name`: ``trail`` is the offset of
    the hi-bit byte that ends a SHORT / RUN-ESCAPE name, ``-1`` for the LONG
    form (which has none)."""
    nlen = length_byte - 2
    if nlen < 1:
        return None
    lit = b[pos : pos + nlen]
    if len(lit) == nlen and _OPJU_WIN_NAME_RE.fullmatch(lit):
        name, q = lit, pos + nlen
        if q >= len(b):
            return None
        if b[q] != _RUN_ESCAPE:  # SHORT form: any hi-bit trail
            return (name.decode("latin1"), q) if b[q] >= 0x80 else None
        ch = b[q + 1 : q + 2]
        if not _NAME_CHAR_RE.fullmatch(ch):
            return None
        name, q = name + ch * 3, q + 2
        n = b[q] if q < len(b) else 0
        if 1 <= n < 0x80:  # literal segment after the run
            seg = b[q + 1 : q + 1 + n]
            if len(seg) < n or not _NAME_SEG_RE.fullmatch(seg):
                return None
            name, q = name + seg, q + 1 + n
        if q < len(b) and 0x80 <= b[q] < _RUN_ESCAPE:
            return name.decode("latin1"), q
        return None
    run = _NAME_RUN_RE.match(b, pos)  # LONG form
    if run is None or not _LONG_NAME_LEN[0] <= len(run.group()) <= _LONG_NAME_LEN[1]:
        return None
    if nlen <= len(run.group()) or b[run.end() : run.end() + 1] != b"\x00":
        return None
    return run.group().decode("latin1"), -1


@last_call
def _opju_windows(b: bytes) -> tuple[tuple[int, str], ...]:
    out: list[tuple[int, str]] = []
    seen: set[str] = set()
    for m in _OPJU_WIN_HEAD_RE.finditer(b):
        name = _window_name(b, m.end(), m.group(1)[0])
        if name is not None and name not in seen:
            seen.add(name)
            out.append((m.start(), name))
    return tuple(out)


def iter_opju_windows(b: bytes) -> list[tuple[int, str]]:
    """Every page header as ``(match_offset, name)``, file-stream order,
    first occurrence per name. Shared by the folder tree (ordinal order)
    and ``opju_figure_curves.opju_pages`` (span scoping). Scanned once per
    stream per import (``opju_memo``): a figure import asks per layer."""
    return list(_opju_windows(b))


def _enumerate_opju_windows(b: bytes) -> list[str]:
    """Window (worksheet/graph/table) names in file-stream = ordinal order."""
    return [name for _pos, name in iter_opju_windows(b)]


def _opju_read_entries(b: bytes, q: int, nwin: int, hi: int) -> tuple[list[int] | None, int]:
    """Parse ``nwin`` window entries at ``q``; ``(None, q)`` on the first byte
    that isn't a valid entry — so a candidate count position whose bytes don't
    form a clean entry run is rejected rather than mis-read."""
    ords: list[int] = []
    n = len(b)
    for k in range(nwin):
        if b[q : q + 3] == b"\x80\x01\x85":  # ordinal 0 (short form)
            ords.append(0)
            q += 4
        elif b[q : q + 3] == b"\x80\x04\x81":  # ordinal >= 1 (1-byte tagged value)
            ln = b[q + 3]
            ords.append(int.from_bytes(b[q + 4 : q + 4 + ln], "little"))
            q += 4 + ln + 2
        else:
            return None, q
        if k < nwin - 1 and q < n and b[q] == 0x00:  # inter-entry separator
            q += 1
        if q > hi:
            return None, q
    return ords, q


def _opju_peek_nsub(b: bytes, p: int) -> tuple[int, bool]:
    """Subfolder count at ``p``: a separator here => leaf (0, it's an
    ancestor's); ``<2*nsub>`` then a separator => that many children. The bool
    reports whether a separator was seen (used to accept a 0-window count)."""
    for sep in _OPJU_SEPS:
        if b[p : p + len(sep)] == sep:
            return 0, True
    for sep in _OPJU_SEPS:
        if p < len(b) and b[p] % 2 == 0 and b[p + 1 : p + 1 + len(sep)] == sep:
            return b[p] // 2, True
    return 0, False


def _parse_opju_folder_seq(b: bytes) -> list[tuple[str, list[int], int]]:
    """Preorder ``(name, [ordinals], subfolder_count)`` per folder record.

    Each folder's window count is found by scanning for ``0A <2*nwin> [00]
    <entries>`` validated by a clean entry run — 4.3811 puts it just after the
    "ub" attrs, 4.3380 after a ``<OriginStorage/>`` block, so no fixed anchor
    works. A folder with no entries is accepted only when a subfolder separator
    precedes its name block (a real empty folder is always introduced by one),
    which keeps stray data that looks like a name block from becoming a phantom
    folder. Returns ``[]`` when nothing parses (caller degrades to flat).
    """
    blocks: list[tuple[int, int, str]] = []
    n = len(b)
    cursor = 0  # a matched block consumes its own name span (no overlap)
    for cand in _NAME_BLOCK_CANDIDATE.finditer(b):
        i = cand.start()
        if i >= n - 8:
            break
        if i < cursor:
            continue
        size = int.from_bytes(b[i : i + 4], "little")
        if (
            1 <= size <= 64
            and b[i + 4] == 0x0A
            and b[i + 4 + size] == 0x00
            and b[i + 5 + size] == 0x0A
        ):
            blocks.append((i, i + 5 + size + 1, b[i + 5 : i + 4 + size].decode("latin1")))
            cursor = i + 5 + size
    seq: list[tuple[str, list[int], int]] = []
    for bi, (start, name_end, name) in enumerate(blocks):
        hi = blocks[bi + 1][0] if bi + 1 < len(blocks) else n
        found: tuple[str, list[int], int] | None = None
        p = name_end
        while True:
            p = b.find(b"\x0a", p, hi - 1)  # only 0A bytes can start a count
            if p < 0:
                break
            if b[p + 1] % 2 == 0:
                nwin = b[p + 1] // 2
                q = p + 2
                if q < n and b[q] == 0x00:  # optional separator before entries
                    q += 1
                ords, qend = _opju_read_entries(b, q, nwin, hi)
                if ords is not None:
                    nsub, has_sep = _opju_peek_nsub(b, qend)
                    if nwin > 0 or has_sep:
                        found = (name, ords, nsub)
                        break
            p += 1
        if found is None and any(sep in b[max(0, start - 28) : start] for sep in _OPJU_SEPS):
            found = (name, [], 0)  # SEP-introduced empty folder
        if found is not None:
            seq.append(found)
    return seq


def _reconstruct_opju(seq: list[tuple[str, list[int], int]]) -> _FolderNode | None:
    """Rebuild the folder tree from the preorder + per-folder child counts.

    Returns ``None`` if the sequence isn't a consistent tree (every non-root
    folder must be exactly one folder's child) — fail-closed, never a guess.
    """
    if sum(nsub for _n, _o, nsub in seq) != len(seq) - 1:
        return None
    nodes = [_FolderNode(name=nm, windows=list(ords)) for nm, ords, _ns in seq]
    stack: list[list[int]] = [[0, seq[0][2]]]
    idx = 1
    while idx < len(seq) and stack:
        frame = stack[-1]
        if frame[1] <= 0:
            stack.pop()
            continue
        frame[1] -= 1
        nodes[frame[0]].subfolders.append(nodes[idx])
        stack.append([idx, seq[idx][2]])
        idx += 1
    if idx != len(seq):
        return None
    return nodes[0]


def opju_folder_paths(b: bytes) -> dict[str, list[str]]:
    """Map every ``.opju`` window's short name to its Project Explorer path.

    Root-exclusive, same contract as :func:`quantized.io.origin_project.tree.
    opj_folder_paths` (a book in the project root maps to ``[]``; strays are
    absent). Decodes the CPYUA folder tree for both container sub-versions
    (4.3811 and 4.3380 — see the module docstring); other/newer containers and
    any framing or consistency mismatch return ``{}`` so the import degrades to
    a flat project folder rather than a guess. Never raises.
    """
    try:
        seq = _parse_opju_folder_seq(b)
        if not seq:
            return {}
        root = _reconstruct_opju(seq)
        if root is None:
            return {}
        names = _enumerate_opju_windows(b)
        max_ord = max((o for _n, ords, _ns in seq for o in ords), default=-1)
        # every referenced ordinal must resolve — otherwise the window
        # enumeration is incomplete and any mapping would be wrong.
        if max_ord >= len(names):
            return {}
        out: dict[str, list[str]] = {}
        _flatten(root, names, (), out)
        return out
    except (IndexError, UnicodeDecodeError, struct.error, ValueError, RecursionError):
        return {}

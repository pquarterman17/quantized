"""Shared, pure parsing primitives used across io/ parsers.

Ports of the MATLAB helpers parseColHeader + resolveColumnShorthand.
"""

from __future__ import annotations

import zipfile
import zlib
from collections.abc import Mapping, Sequence
from pathlib import Path

__all__ = [
    "CORRUPT_ARCHIVE_ERRORS",
    "NO_COLUMN",
    "decode_text",
    "looks_binary",
    "looks_utf16_without_bom",
    "reject_binary",
    "parse_col_header",
    "read_head",
    "read_text",
    "resolve_column",
    "split_trailing_unit",
]

NO_COLUMN = -1

#: What a damaged ZIP-of-XML file (``.brml``, ``.xlsx``) raises while it is
#: read: a bad header or checksum (``BadZipFile``), a broken or cut-off
#: deflate stream (``zlib.error`` / ``EOFError``), a garbled compression-method
#: field (``NotImplementedError``), XML that does not parse (``ET.ParseError``
#: and lxml's ``XMLSyntaxError`` both subclass ``SyntaxError``). None is a
#: ``ValueError``, so the import routes answered 500; the archive parsers
#: re-raise these as a ``ValueError`` naming the file.
CORRUPT_ARCHIVE_ERRORS: tuple[type[Exception], ...] = (
    zipfile.BadZipFile,
    zlib.error,
    EOFError,
    NotImplementedError,
    SyntaxError,
)

_UTF8_BOM = b"\xef\xbb\xbf"
_UTF16_BOMS = (b"\xff\xfe", b"\xfe\xff")


def decode_text(raw: bytes) -> str:
    """Decode an instrument text file's bytes, BOM-aware.

    A UTF-8 / UTF-16 byte-order mark selects that codec and is dropped (left
    in place it glued ``"ï»¿"`` onto the first cell, which turned a headerless
    file's first number into text and dropped that row). Otherwise strict
    UTF-8 is tried first -- a UTF-8 ``"µemu"`` decoded as latin-1 is the
    mojibake ``"Âµemu"`` -- and anything that is not valid UTF-8 falls back to
    latin-1, which maps every byte, so the legacy 8-bit exports these parsers
    were written for decode exactly as before. Pure ASCII is identical under
    all three.
    """
    if raw.startswith(_UTF8_BOM):
        return raw[len(_UTF8_BOM) :].decode("utf-8", errors="replace")
    if raw.startswith(_UTF16_BOMS):
        return raw.decode("utf-16", errors="replace")
    if looks_utf16_without_bom(raw):
        return decode_utf16_without_bom(raw)
    reject_binary(raw)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    # A DOS end-of-file marker (Ctrl-Z) some old acquisition programs append
    # would otherwise import as a final all-NaN row.
    return text.rstrip("\x1a") if text.endswith("\x1a") else text


#: Bytes a text file may hold below 0x20: tab, LF, FF, CR, Ctrl-Z (DOS end of
#: file) and ESC (terminal colour codes some loggers leave in).
_TEXT_CONTROLS = frozenset(b"\t\n\x0c\r\x1a\x1b")
#: How much of a file the binary check reads, and the share of control bytes
#: (NUL included) above which it is binary: random bytes run ~11 %, text ~0 %.
_BINARY_PROBE = 4096
_BINARY_CONTROL_SHARE = 0.05


def looks_binary(raw: bytes) -> bool:
    """Is ``raw`` (the start of a file) binary content rather than text? A NUL
    byte, or a high share of other control bytes, never occurs in the 7/8-bit
    or UTF-8 text the parsers read (BOM-marked and BOM-less UTF-16, whose NULs
    are legitimate, are routed away before this runs)."""
    head = raw[:_BINARY_PROBE]
    if not head:
        return False
    if b"\x00" in head:
        return True
    odd = sum(1 for b in head if (b < 0x20 and b not in _TEXT_CONTROLS) or b == 0x7F)
    return odd / len(head) > _BINARY_CONTROL_SHARE


def reject_binary(raw: bytes) -> None:
    """Raise ``ValueError`` (the routes answer 4xx with the message) for binary
    content, so a renamed image or random bytes is refused instead of importing
    as a dataset of garbage cells."""
    if looks_binary(raw):
        raise ValueError(
            "this file is binary, not a text table (it holds NUL or control bytes); "
            "check that it is the instrument export, not a renamed image or archive"
        )


def decode_utf16_without_bom(raw: bytes) -> str:
    """Decode text `looks_utf16_without_bom` accepted (LE unless byte 0 is NUL)."""
    return raw.decode("utf-16-le" if raw[0:1] != b"\x00" else "utf-16-be", errors="replace")


def looks_utf16_without_bom(raw: bytes) -> bool:
    """BOM-less UTF-16 text (some Windows tools): mostly-ASCII code units leave
    every other byte NUL. Read as latin-1 it was a NUL-studded single column."""
    head = raw[:4096]
    if len(head) < 4 or len(head) % 2:
        head = head[: len(head) - len(head) % 2]
    if len(head) < 4:
        return False
    even_nul = head[0::2].count(0) / (len(head) // 2)
    odd_nul = head[1::2].count(0) / (len(head) // 2)
    return (odd_nul > 0.4 and even_nul == 0.0) or (even_nul > 0.4 and odd_nul == 0.0)


def read_text(path: str | Path) -> str:
    """Read a whole text file through :func:`decode_text`."""
    return decode_text(Path(path).read_bytes())


def read_head(path: str | Path, nbytes: int = 65536, *, encoding: str = "latin-1") -> str:
    """Read and decode at most ``nbytes`` bytes from the start of ``path``.

    Shared by every content sniffer that only needs to inspect a small
    header/preamble region. Replaces the ``Path(path).read_text(...)[:N]``
    pattern, which pulls the WHOLE file into memory just to inspect its
    first few KB -- P0.4 measured ~140 MB of throwaway reads sniffing a
    70 MB CSV before import even begins (``is_sims_file``/``is_lakeshore_file``
    each ``read_text()``-ing the full file twice more on top of the parse
    itself). The default cap (64 KB) comfortably covers every existing sniff
    region (the largest today is 4 KB), so swapping in this reader changes
    nothing observable.

    latin-1 maps every byte to a code point 1:1, so truncating at an
    arbitrary byte boundary can never split a multi-byte character; other
    encodings use ``errors="replace"`` for the same reason a truncated read
    would otherwise risk.

    A leading UTF-8 byte-order mark is dropped, so a sniffer anchored on the
    first line (``line.startswith("#")``) sees the same text the parser will.
    A UTF-16 one selects UTF-16, as :func:`decode_text` does for the parse:
    read as latin-1, every other character was a NUL and no sniffer matched.
    """
    with Path(path).open("rb") as fh:
        raw = fh.read(nbytes)
    if raw.startswith(_UTF8_BOM):
        raw = raw[len(_UTF8_BOM) :]
    elif raw.startswith(_UTF16_BOMS):
        return raw[: len(raw) // 2 * 2].decode("utf-16", errors="replace")
    elif encoding == "latin-1" and looks_utf16_without_bom(raw):
        return decode_utf16_without_bom(raw[: len(raw) // 2 * 2])
    return raw.decode(encoding, errors="replace")


def split_trailing_unit(text: str, opener: str = "(", closer: str = ")") -> tuple[str, str] | None:
    r"""``(name, unit)`` of a trailing ``name (unit)``, both unstripped, else ``None``.

    Matches exactly what ``^(.+?)\s*\(([^)]+)\)\s*$`` matched (square brackets
    likewise), in one pass: that pattern backtracks quadratically on a long cell.
    """
    body = text.rstrip()
    if not body.endswith(closer):
        return None
    last = len(body) - 1
    start = body.find(opener, max(body.rfind(closer, 0, last) + 1, 1), last - 1)
    if start < 0:
        return None
    end = start
    while end > 1 and body[end - 1].isspace():
        end -= 1
    name = body[:end]
    return None if "\n" in name else (name, body[start + 1 : last])


def parse_col_header(raw: str) -> tuple[str, str]:
    """Split ``'Magnetic Field (Oe)'`` -> ``('Magnetic Field', 'Oe')``.

    No parenthesised unit -> ``(trimmed name, '')``. Mirrors parseColHeader.
    """
    name = raw.strip()
    if not name:
        return "", ""
    split = split_trailing_unit(name)
    if split:
        return split[0].strip(), split[1].strip()
    return name, ""


def _match_column(needle: str, col_names: Sequence[str]) -> int | None:
    """Exact (case-insensitive) match, else partial; shortest matching name wins."""
    lowered = needle.lower()
    for i, name in enumerate(col_names):
        if name.lower() == lowered:
            return i
    matches = [i for i, name in enumerate(col_names) if lowered in name.lower()]
    if not matches:
        return None
    return min(matches, key=lambda i: len(col_names[i]))


def resolve_column(
    spec: int | str,
    col_names: Sequence[str],
    shorthand_map: Mapping[str, str] | None = None,
    label: str = "column",
) -> int:
    """Resolve a column spec to a 0-based index (mirrors resolveColumnShorthand).

    Order: int index -> empty (``NO_COLUMN``) -> [shorthand target, then the
    literal spec], each tried exact (ci) then partial (ci, shortest name wins)
    -> ``KeyError``. The literal-spec fallback lets ``"field"`` resolve a column
    named literally ``Field`` (MPMS-classic naming) when the shorthand target
    ``"Magnetic Field"`` is absent.
    """
    if isinstance(spec, int):
        if 0 <= spec < len(col_names):
            return spec
        raise IndexError(f"{label} index {spec} out of range (0-{len(col_names) - 1})")

    needle = spec.strip()
    if not needle:
        return NO_COLUMN

    # Try the shorthand target first (keeps current behaviour), then the literal
    # spec as a fallback so non-canonical column names still resolve.
    candidates: list[str] = []
    if shorthand_map:
        for short, target in shorthand_map.items():
            if needle.lower() == short.lower():
                candidates.append(target)
                break
    candidates.append(needle)

    for cand in candidates:
        hit = _match_column(cand, col_names)
        if hit is not None:
            return hit

    raise KeyError(f"cannot resolve {label} '{spec}'. Available: {list(col_names)}")

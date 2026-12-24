"""A ``.opju`` book's long name: the first line of its window header's label.

A window header is the ``.opj`` one (``windows._book_label``) with its zero runs packed::

    0a [00] 80 <varint: packed length> <tokens> <varint: label length> <label> ...

The tokens unpack to the fixed region of 195 bytes in every one of the 494 windows measured, and
the length after them counts the label with its NUL. The label's first line is what Origin shows
as ``page.longname$`` (all 55 titled books of 48 files, COM read-back; the 121 with no label show
none); the lines after it are per-sheet text such as the imported files' names. Until now only a
book with a file name next to its columns had a title, and every other one was called by its short
name. A header that does not read this way titles nothing (ledger F-1533).
"""

from __future__ import annotations

import re
from collections.abc import Collection

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_codec import CodecError, _read_varint
from quantized.io.origin_project.opju_embedded_pages import span_pages
from quantized.io.origin_project.tree_opju import iter_opju_windows
from quantized.io.origin_project.windows import BookMeta, label_lines

__all__ = ["add_opju_book_titles", "window_label"]

_HEAD = re.compile(rb"\x0a\x00?\x80")
_FIXED = 0xC3  # the unpacked fixed region
_LABEL_MAX = 1 << 16


def window_label(b: bytes, start: int) -> str | None:
    """The label of the window header at ``start`` ("" when it has none), or None when the
    header does not read."""
    head = _HEAD.match(b, start)
    if head is None:
        return None
    try:
        packed, p = _read_varint(b, head.end())
        raw = rle_expand(b, p, packed, _FIXED)
        size, q = _read_varint(b, p + packed)
    except (CodecError, IndexError):
        return None
    if raw is None or len(raw) != _FIXED or size > _LABEL_MAX or q + size > len(b):
        return None
    text = b[q : q + size]
    if size and b"\x00" not in text:
        return None
    text = text.split(b"\x00", 1)[0]
    try:
        return text.decode("utf-8")
    except UnicodeDecodeError:
        return text.decode("latin1")


def add_opju_book_titles(
    books_meta: dict[str, BookMeta], b: bytes, books: Collection[str]
) -> dict[str, str]:
    """Set the long name of each of ``books`` (short names, ``Book@N`` for a sheet) from its
    window, and return every window's title by short name. Two windows with one name title
    neither."""
    titles: dict[str, str] = {}
    comments: dict[str, str] = {}
    twice: set[str] = set()
    for start, name in span_pages(b, iter_opju_windows(b)):
        label = window_label(b, start)
        if label is None:
            continue
        if name in titles:
            twice.add(name)
        title, comments[name] = label_lines(label)
        titles[name] = title if title and title.isprintable() else name
    for name in twice:
        del titles[name]
    for name in dict.fromkeys(k.partition("@")[0] for k in books):
        if name in titles:
            meta = books_meta.setdefault(name, BookMeta(name, name))
            meta.long_name, meta.comment = titles[name], comments[name]
    return titles

"""A workbook's LONG NAME in an ``.opju`` (F-1308), for the title code ``%(?Y, @WL)``.

Origin's ``@WL`` option names the plotted column's WORKBOOK by its long name (``page.longname$``).
The import keeps the short name only, so that code stayed unresolved and an axis drew a joined
list of its columns (``mcm`` Graph124: Origin prints ``Eyesight``).

**Where.** The workbook's header object is ``09 00 00 <short name> <varint> ...``. Within 260
bytes after the name the long name stands as a length-prefixed C string, ``8f|9f <n> <text> 00``
with ``n`` = the text's length plus one, followed by ``00 0a <1 to 4 bytes> 01 <n> Script | TREE |
SYSTEM`` (the next property's name)::

    09 00 00 'Book124' 8f 0c .. 39 9f 09 'Eyesight' 00 0a 81 02 01 0b 'Script'

**What is returned.** The text when exactly ONE distinct printable ASCII string qualifies after
every header of that name, else ``None`` (no long name, an unreadable header, a conflict): never a
guess. A long name equal to the short name is not a long name.

**Evidence.** COM ``page.longname$`` of every workbook of the 10 box projects of the owner corpus
(``tools/plot_corpus/book_long_judge.py``): see ledger F-1308 for the counts. The decoder fails
closed where Origin has a long name the header layout hides.

Pure library: bytes in, a string out.
"""

from __future__ import annotations

import re

__all__ = ["book_long_name"]

_TAIL = re.compile(
    rb"[\x8f\x9f]([\x02-\x7f])([\x20-\x7e]{1,120}?)\x00\x0a.{1,4}?\x01[\x04-\x0c]"
    rb"(?:Script|TREE|SYSTEM)",
    re.DOTALL,
)
_WINDOW = 260


def book_long_name(raw: bytes, short: str) -> str | None:
    """The long name of the workbook whose short name is ``short`` (module docstring)."""
    if not short.isascii() or not short:
        return None
    found: set[str] = set()
    head = b"\x09\x00\x00" + short.encode() + b"[\x80-\xff]"
    for m in re.finditer(head, raw):
        seg = raw[m.end() : m.end() + _WINDOW]
        for start in range(len(seg)):
            t = _TAIL.match(seg, start)
            if t and t.group(1)[0] == len(t.group(2)) + 1:
                found.add(t.group(2).decode("ascii"))
                break
    if len(found) != 1:
        return None
    (name,) = found
    return None if name == short else name

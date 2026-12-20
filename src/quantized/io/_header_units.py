"""Split a unit out of a column header: ``'Temp (C)'`` -> ``('C', 'Temp')``.

Moved out of :mod:`quantized.io.delimited` (which had reached its 500-line
ceiling); ``delimited`` re-exports `_extract_units`, so its other
readers (``excel``, ``xrd_export_read``, ``import_parse``) keep one import
path. Pure: a string in, two strings out.
"""

from __future__ import annotations


def _split_trailing_bracket(header: str, opener: str, closer: str) -> tuple[str, str] | None:
    """``('Temp (C)', '(', ')')`` -> ``('C', 'Temp')``; ``None`` if no match.

    A hand-rolled scan, not a regex. The regexes this replaces --
    ``(.+?)\\s*\\(([^)]+)\\)\\s*$`` and its ``[...]`` twin -- were quadratic
    (CodeQL ``py/polynomial-redos``): ``.`` also matches a space, so ``.+?``
    and ``\\s*`` can split the same run of blanks in as many ways as it is
    long, and every one of them is retried before a header with no bracket is
    rejected. Column headers come straight out of an untrusted instrument file,
    so a row of long blank-padded headers was enough to stall a parse. This
    scan is linear and allocation-free apart from the two returned slices.

    Behaviour is preserved exactly, including the awkward corners:

    * the closer must be the LAST character (bar trailing whitespace), and the
      unit may not itself contain one -- so ``'a (b) c (d)'`` yields ``'d'``;
    * the unit must be non-empty and something must precede the opener, so
      ``'Temp ()'`` and ``'(C)'`` both fail and leave the header alone;
    * the opener is the FIRST one that can still satisfy the above, which is
      why ``'a ((b)'`` yields the unit ``'(b'`` rather than ``'b'``;
    * ``.`` never matched a newline, so a label spanning lines still fails.
    """
    body = header.rstrip()
    if not body.endswith(closer):
        return None
    before_closer = body[:-1]
    newline = body.find("\n")
    # The unit may not contain a closer, so the opener must sit after the last
    # one; and something must precede it, so index 0 is never a candidate.
    start = max(1, before_closer.rfind(closer) + 1)
    limit = len(before_closer) - 1  # the opener must leave a non-empty unit
    while start < limit:
        start = before_closer.find(opener, start)
        if start < 0 or start >= limit:
            return None
        if newline < 0 or newline >= _label_length(body, start):
            return before_closer[start + 1 :].strip(), body[:start].strip()
        # A newline inside the label itself is fatal (``.`` never matched one),
        # but one in the run of blanks before the opener is not -- so keep
        # looking rather than giving up on the header.
        start += 1
    return None


def _label_length(body: str, start: int) -> int:
    """Length of the shortest ``(.+?)`` that can precede the opener at ``start``.

    ``.+?`` is non-greedy and ``\\s*`` mops up the rest, so the label proper
    ends at the last non-blank before the opener -- but it must be at least one
    character even when everything before the opener is blank.
    """
    end = start
    while end > 1 and body[end - 1].isspace():
        end -= 1
    return end


#: Bracketed words that say which pass or processing a column is, never a unit (Nanonis writes
#: ``Current (A) [bwd] [filt]``). A closed list: an unknown bracket may be the unit itself.
_COLUMN_TAGS = frozenset({"avg", "bwd", "filt", "fwd"})


def _split_trailing_tags(header: str) -> tuple[str, str]:
    """``'Current (A) [bwd] [filt]'`` -> ``('Current (A)', '[bwd] [filt]')``; no tags: ``''``.

    Only a known tag or a sweep number (``[00001]``) counts, and only right after a ``(unit)``:
    ``'Moment (filtered) [emu]'`` keeps its unit ``emu``.
    """
    body = header.rstrip()
    tags: list[str] = []
    while body.endswith("]"):
        start = body.rfind("[")
        word = body[start + 1 : -1].strip() if start > 0 else ""
        if not (word.lower() in _COLUMN_TAGS or (word.isascii() and word.isdigit())):
            break
        tags.append(f"[{word}]")
        body = body[:start].rstrip()
    return (body, " ".join(reversed(tags))) if tags and body.endswith(")") else (header, "")


def _extract_units(header: str) -> tuple[str, str]:
    """``'Temp (C)'`` -> ``('C', 'Temp')`` (also ``[...]``). Returns (unit, label)."""
    body, tags = _split_trailing_tags(header)
    found = _split_trailing_bracket(body, "(", ")") if tags else None
    if found is not None:
        return found[0], f"{found[1]} {tags}"
    for opener, closer in (("(", ")"), ("[", "]")):
        found = _split_trailing_bracket(header, opener, closer)
        if found is not None:
            return found
    return "", header

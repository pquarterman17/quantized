"""One ``.opju`` column-id record's field run: name, designation marker, X partner.

Split out of ``opju_figure_curves`` (its 500-line ceiling). ``parse_column_record`` reads the
record the id table is built from. Besides the X / Y / error designations it reads a **Z** column
(offset-17 code ``05`` with the ``20 61`` marker; F-030's COM-checked store codes: LabTalk type 6
stores 5): the id table keeps it APART from the other ids (``ColumnIdTable.z_ids``), because Origin
plots a Z column in a box / violin / strip plot (the COM plot list of ``OverallError`` ``Graph6`` to
``Graph9`` names ``C``, whose designation is Z, as the third box) and in nothing the importer draws
otherwise.
"""

from __future__ import annotations

import re

__all__ = ["X_ERROR_CODE", "parse_column_record", "walk_fields"]

# Per-column plot-designation markers (same bytes windows_opju.py validates).
_MARKS = {b"\x21\x51": "X", b"\x21\x61": "Y", b"\x30\x61": "Y-error"}
# `30 61` marks any error column; code 6 makes it X-error (2026b COM, item 72).
X_ERROR_CODE = 6
# `20 61` is a label OR a Z column (F-030); only the record code 5 makes it Z, so a bare `20 61`
# stays unread, and a code-5 record behind any other marker fails closed.
_Z_MARK = b"\x20\x61"
_Z_CODE = b"\x05"

_MAX_FIELDS = 10  # field-walk runaway backstop; real records resolve in <= 6
# Column short-name gate: no 16-char ceiling (the old {0,15} was a corpus
# maximum — a longer user-renamed short name made the column's id unresolvable
# and silently dropped every curve plotting it; 2026-07-06 genericity audit).
# The structural guards (the 09-separator field walk + designation marker)
# carry the precision; digit-led short names are legal in Origin.
_NAME_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_]*\Z")


def walk_fields(b: bytes, p: int) -> list[bytes]:
    """The tagged-field run at ``p``: payload per ``<tag 0x80-0x9f> <len>
    <payload>`` field, stopping at the first byte that isn't a field tag."""
    out: list[bytes] = []
    n = len(b)
    for _ in range(_MAX_FIELDS):
        if p + 2 > n or not 0x80 <= b[p] <= 0x9F:
            break
        ln = b[p + 1]
        payload = b[p + 2 : p + 2 + ln]
        if len(payload) < ln:
            break
        out.append(payload)
        p += 2 + ln
    return out


def parse_column_record(b: bytes, after_id: int) -> tuple[str, str | None, int | None] | None:
    """Decode one column record's field run (starting just past the id).

    Returns ``(short_name, designation, x_partner_id)`` or ``None`` when the
    record doesn't resolve — dropped, never guessed. The name field must be
    followed by the fixed ``09`` separator field AND a designation-marker
    field within the next 3 fields (both checks together are what reject
    coincidental byte runs; see module docstring).
    """
    fields = walk_fields(b, after_id + 1)  # +1: skip the uninterpreted <pb> byte
    for i in range(len(fields) - 1):
        payload = fields[i]
        body = payload[1:] if payload[:1] in (b"\x02", b"\x03", _Z_CODE, b"\x06") else payload
        try:
            name = body.decode("ascii")
        except UnicodeDecodeError:
            continue
        if not _NAME_RE.match(name) or fields[i + 1][:1] != b"\x09":
            continue
        for later in fields[i + 1 : i + 4]:
            mark = later[-2:] if len(later) >= 2 else b""
            if payload[:1] == _Z_CODE:
                if mark == _Z_MARK:  # code 5 + `20 61`: a Z column
                    return name, "Z", None
                continue  # code 5 behind any other marker is not read
            if mark in _MARKS:
                desig = _MARKS[mark]
                if payload[:1] == b"\x06":  # offset-17 code 6 = X-error (F-030, F-121)
                    return (name, "X-error", None) if desig == "Y-error" else None
                y4 = desig == "Y" and len(later) == 4
                return name, desig, (int.from_bytes(later[:2], "little") if y4 else None)
        return None  # name shape found but no designation marker: not a column record
    return None

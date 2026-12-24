"""Axis titles of a ``.opju`` layer, read from the 2026b text frame (F-210).

**The gap.** The routed text scan (``opju_figure_text``) reads a text object's
text from ``<tag> 01 80 <tlen> <text> 00``. A file written by the newer Origin
(2026b) puts one more byte in front of the length, ``<tag> 01 80 85 <tlen>
<text> 00``, so the scan found no text in such a file and every layer of it
imported with no axis titles (the plot then drew the column labels). The two
forms never meet in one file: the census (F-210) found 172 files with only the
``85`` form and 107 with only the direct one.

**What is read.** In one layer's window, the objects named ``XB`` (bottom axis
title), ``YL`` (left) and ``YR`` (right). The title is the first ``85`` frame
after the object's name header and before the next header, within
``_WINDOW`` bytes (the measured distance is 44 to 79). ``XT`` (top axis title)
has no figure field and is not read. The tag byte is ``86`` or ``a8``.

**Attribution.** A layer's window runs from its anchor to the next one, so each
window holds that layer's own objects: a multi-layer page gives each layer its
own title (``Q (nm...)`` on layer 2, ``%(?X)`` on layer 1, in specimen
``Fixed Lambdas SI``). A window with two objects of one name is ambiguous and
that name reads no title; none occurs in the corpus.

**Visibility.** Origin keeps a title object whose text is set while its ``show``
property is 0 (a layer whose axis is hidden). The object's rectangle record, the
last ``88 00 <n> 00 00 <flag> 01`` within 26 bytes before its name header, holds
the property in ``flag``: ``22`` / ``02`` shown, ``32`` / ``12`` hidden (bit
``10`` = hidden). Origin's own read-back (``show``) of 2,271 title objects in
147 files agreed with the flag on every one (1,174 shown, 1,097 hidden). A hidden
object reads no title, and an object with no such record, or any other flag
value, reads none either.

**Fail closed.** No title is read, never a guess, for:

- a length that is not ``02``-``7f``, a missing NUL, or text that is not strict
  UTF-8 (the ``tlen >= 80`` form is not decoded);
- any control character other than a line break. The plot's title is one line, so the
  lines of a multi-line title are joined by one space (F-355): the words are Origin's;
- any ``%(`` or ``$(`` placeholder except a lone auto code ``%(?X)`` / ``%(?Y)`` (with an
  option), which is kept for ``opju_auto_titles`` to resolve from the first curve (F-500);
- a backslash that does not open an escape the sanitiser knows (``\\mu``, ``\\log``,
  a lone ``\\``);
- a ``\\g(...)`` run holding a character outside printable ASCII (Origin maps it
  through the Symbol font; typed raw, no ``.opju`` case has been compared), or a rendered
  title with a backslash left in it, a control or an unassigned character.

The text goes through ``clean_richtext``, the sanitiser every other title uses.
A title that sanitises to nothing (the single space Origin keeps for a blank
title) is no title.

Pure library: bytes in, strings out.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from quantized.io.origin_project.opju_auto_titles import auto_code
from quantized.io.origin_project.opju_figure_text import _object_headers
from quantized.io.origin_project.opju_text_records import text_records
from quantized.io.origin_project.origin_richtext import clean_richtext, latex_runs

__all__ = [
    "absent_axis_titles",
    "axis_title_fields",
    "framed_axis_titles",
    "hidden_axis_titles",
    "top_axis_title",
]

_BUCKET = {"XB": "x_title", "YL": "y_title", "YR": "y2_title"}
_TITLE_OBJECTS = frozenset({"XB", "YL", "YR", "XT"})  # the four title objects of a layer
_WINDOW = 128  # bytes after a header searched for its frame (measured 44-79)
# <tag> 01 80 85 <tlen>: group 1 = tlen (02-7f, the text and its NUL)
# the rectangle record before a name header: group 1 = its flag byte (module docstring)
_RECT = re.compile(rb"\x88\x00.\x00\x00([\x02\x12\x22\x32])\x01", re.DOTALL)
_PRE = 26  # bytes before a header searched for it
_SHOWN = (0x02, 0x22)
_HIDDEN = (0x12, 0x32)
_FRAME = re.compile(rb"[\x86\xa8]\x01\x80\x85([\x02-\x7f])", re.DOTALL)
_SYMBOL_RUN = re.compile(r"\\g\(([^)]*)\)")
# every backslash must open an escape the sanitiser knows: \b( \i( \u( \g( \+( \-(
# \f:Font( \c<n>( \p<n>( or \(
_ESCAPE = re.compile(r"\\(?:[biug+\-]|f:[^()]*|c\d+|p\d+)?\(")


def _flag(b: bytes, pos: int) -> int | None:
    """The visibility flag of the object whose name header is at ``pos``, ``None`` if unproven."""
    found = list(_RECT.finditer(b, max(0, pos - _PRE), pos))
    return found[-1].group(1)[0] if found else None


def _is_shown(b: bytes, pos: int) -> bool:
    """Whether the object whose name header is at ``pos`` is shown (module docstring)."""
    return _flag(b, pos) in _SHOWN


def hidden_axis_titles(b: bytes, start: int, end: int) -> frozenset[str]:
    """The axes (``x`` / ``y`` / ``y2``) of the layer window whose title object is proven HIDDEN.

    Proven means a title object that occurs once in the window and carries a hidden rectangle
    flag (F-330). The text form (direct or ``85``) plays no part: the flag is the object's own.
    """
    seen: dict[str, list[int | None]] = {}
    for pos, name in _object_headers(b, start, end):
        if name in _BUCKET:
            seen.setdefault(name, []).append(_flag(b, pos))
    # the object's own record says so too (F-415: header bit 10, F-666): a title whose rectangle
    # flag does not read is still proven hidden by it
    recorded = {r.name for r in text_records(b, start, end) if r.name in _BUCKET and r.hidden}
    return frozenset(
        _BUCKET[n].removesuffix("_title")
        for n, flags in seen.items()
        if len(flags) == 1 and (flags[0] in _HIDDEN or (flags[0] is None and n in recorded))
    )


def absent_axis_titles(b: bytes, start: int, end: int) -> frozenset[str]:
    """The axes (``x`` / ``y`` / ``y2``) of the layer window whose title object does not exist.

    Origin has no title to draw where the object is gone (the user deleted it): the COM read-back
    ``exist(obj, 16)`` was false on every such axis of the corpus (F-1320). Only a window that
    holds at least one OTHER title object reads (a header or the object's own text record): a
    window with none is not the 2D layer shape this reads (``hyperspectral`` Graph3 shows titles
    its window has no object for).
    """
    present = {n for _, n in _object_headers(b, start, end) if n in _TITLE_OBJECTS}
    present |= {r.name for r in text_records(b, start, end) if r.name in _TITLE_OBJECTS}
    if not present:
        return frozenset()
    return frozenset(_BUCKET[n].removesuffix("_title") for n in _BUCKET if n not in present)


def _framed_text(b: bytes, start: int, stop: int) -> str:
    """The strict raw text of the ``85`` frame in ``b[start:stop)``, ``""`` if none."""
    m = _FRAME.search(b, start, min(stop, start + _WINDOW))
    if m is None:
        return ""
    tlen = m.group(1)[0]
    raw = b[m.end() : m.end() + tlen - 1]
    if len(raw) != tlen - 1 or b[m.end() + tlen - 1 : m.end() + tlen] != b"\x00":
        return ""
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return ""


def _display(raw: str) -> str:
    """The display title of a raw frame text, ``""`` when it must fail closed."""
    if not raw.strip():
        return ""
    if "%(" in raw or "$(" in raw:
        # a lone auto code is kept (opju_auto_titles resolves it); other placeholders fail closed
        cleaned = clean_richtext(raw).strip()
        return cleaned if "$(" not in raw and auto_code(cleaned) else ""
    lines = [t.strip() for t in re.split(r"[\r\n]+", raw) if t.strip()]
    broken = "\n" in raw or "\r" in raw
    raw = " ".join(lines) if broken else raw
    if any(unicodedata.category(c).startswith("C") for c in raw):
        return ""
    runs = latex_runs(raw)  # a read \q(LaTeX) run accounts for its own backslashes (F-310)
    if raw.count("\\") != len(_ESCAPE.findall(raw)) + sum(1 + inner for _, inner in runs):
        return ""
    if any(not c.isascii() for run in _SYMBOL_RUN.findall(raw) for c in run):
        return ""
    shown = clean_richtext(raw).strip()
    if broken:  # a space before the break inside a run (``\\b(Perceived )``) plus the joint
        shown = re.sub(r" {2,}", " ", shown)
    if "\\" in shown or any(unicodedata.category(c).startswith("C") for c in shown):
        return ""
    return shown


def framed_axis_titles(b: bytes, start: int, end: int) -> dict[str, str]:
    """``x_title`` / ``y_title`` / ``y2_title`` of the layer window ``b[start:end)``.

    Only the keys that read a title are present (module docstring).
    """
    headers = _object_headers(b, start, end)
    objs: dict[str, list[str]] = {}
    for i, (pos, name) in enumerate(headers):
        if name not in _BUCKET:
            continue
        stop = headers[i + 1][0] if i + 1 < len(headers) else end
        text = _display(_framed_text(b, pos, stop)) if _is_shown(b, pos) else ""
        objs.setdefault(name, []).append(text)
    return {_BUCKET[name]: texts[0] for name, texts in objs.items() if len(texts) == 1 and texts[0]}


def _recorded(b: bytes, start: int, end: int) -> dict[str, str]:
    """``{field: raw text}`` of the title objects that occur once in the window, are not hidden and
    whose own record (``opju_text_records``) holds a text (F-1528). It does not depend on the text
    frame of the file's version, so it reads the titles the routed scan drops: an automatic one
    (``%(?Y)``) of the older direct frame, and one in a font named in another script."""
    seen: dict[str, list[Any]] = {}
    for r in text_records(b, start, end):
        if r.name in _BUCKET:
            seen.setdefault(r.name, []).append(r)
    return {
        _BUCKET[n]: rs[0].text
        for n, rs in seen.items()
        if len(rs) == 1 and not rs[0].hidden and rs[0].text is not None
    }


def axis_title_fields(
    b: bytes, start: int, end: int, routed: tuple[str, str, str] | None
) -> dict[str, Any]:
    """The figure fields of a layer's axis titles: ``x_title`` / ``y_title`` / ``y2_title`` (a title
    the routed scan decodes wins over the ``85`` frame, F-210) and ``x_title_hidden`` /
    ``y_title_hidden`` / ``y2_title_hidden``, present and ``True`` only for an axis whose title
    object is proven hidden (F-330) or does not exist in a layer that has other title objects
    (F-1320). A hidden axis has no title text: Origin draws nothing there. A title neither scan
    reads comes from the object's own record (``_recorded``); one that is only spaces draws nothing
    in Origin, so its axis is said hidden too (F-1528).
    """
    framed = framed_axis_titles(b, start, end)
    hidden = hidden_axis_titles(b, start, end)
    out: dict[str, Any] = {}
    for i, ax in enumerate(("x", "y", "y2")):
        out[f"{ax}_title"] = (
            "" if ax in hidden else (routed[i] if routed else "") or framed.get(f"{ax}_title", "")
        )
    gone = {ax for ax in absent_axis_titles(b, start, end) if not out[f"{ax}_title"]}
    for field, raw in _recorded(b, start, end).items():
        ax = field.removesuffix("_title")
        if not out[field] and ax not in hidden | gone:
            out[field] = _display(raw)
            gone |= set() if raw.strip() else {ax}
    return {**out, **{f"{ax}_title_hidden": True for ax in sorted(hidden | gone)}}


def top_axis_title(b: bytes, start: int, end: int) -> str:
    """The text of the layer window's top axis title object ``XT`` (Origin draws it above the plot,
    where a graph's title stands), or ``""``: the object must occur once, not be hidden (its own
    record's flag, F-415: the COM ``show`` agreed on every box layer, F-864), and its text must
    pass the title rules (a placeholder reads none)."""
    found = [r for r in text_records(b, start, end) if r.name == "XT"]
    if len(found) != 1 or found[0].hidden or not found[0].text:
        return ""
    raw = found[0].text
    return "" if "%(" in raw or "$(" in raw else _display(raw)

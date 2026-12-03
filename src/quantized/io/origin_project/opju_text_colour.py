r"""The colour Origin draws a note's text in, when the text itself says so (F-534).

Origin's rich text holds inline colour codes, ``\c<n>(...)``: ``n`` is LabTalk's colour, 1-based
for the palette (1 black, 2 red, 3 green, 4 blue, ...) and ``0x01BBGGRR`` for a direct colour. A
code overrides the colour of the object's record: mobilebandwidth ``Figure_11`` wraps every line of
"Max = 447" in ``\c18881695(...)`` (a dark red) while the record says palette index 14 (orange), and
SOP_meas draws "30 A" in ``\c1(...)``, black, on a record that says red. The markup is stripped
for the plot's text, so the colour has to be read from it here.

Only a text with ONE colour on every visible character reads one: a note is drawn in one colour
here, so a text of several colours keeps its record's. Pure library: text in, colour out.
"""

from __future__ import annotations

from quantized.io.origin_project.curve_style_color import ocolor_to_rgb

__all__ = ["inline_colour"]

_MAX_DEPTH = 64


def _colour_code(text: str, i: int) -> tuple[int, int] | None:
    r"""``(n, offset after the "(")`` of a ``\c<n>(`` code at ``i``, or ``None``."""
    j = i + 2
    while j < len(text) and j - i < 14 and text[j].isascii() and text[j].isdigit():
        j += 1
    if j == i + 2 or j >= len(text) or text[j] != "(":
        return None
    return int(text[i + 2 : j]), j + 1


def _escape_end(text: str, i: int) -> int | None:
    r"""The offset after the ``(`` of any other ``\x(`` / ``\f:Font(`` escape at ``i``."""
    j = text.find("(", i)
    return j + 1 if 0 < j - i < 64 and not any(c in "\r\n)\\" for c in text[i + 1 : j]) else None


def inline_colour(text: str | None) -> str | None:
    """``#RRGGBB`` when every visible character of ``text`` has the same inline colour, else
    ``None`` (no code, several colours, a part without one, or a number that is no colour)."""
    if not text or "\\c" not in text:
        return None
    stack: list[int | None] = [None]
    seen: set[int | None] = set()
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "\\" and i + 1 < len(text):
            code = _colour_code(text, i) if text[i + 1] == "c" else None
            end = code[1] if code else _escape_end(text, i)
            if end is not None:
                if len(stack) >= _MAX_DEPTH:
                    return None
                stack.append(code[0] if code else stack[-1])
                i = end
                continue
        if ch == "(":
            if len(stack) >= _MAX_DEPTH:
                return None
            stack.append(stack[-1])
        elif ch == ")" and len(stack) > 1:
            stack.pop()
        if ch not in "()" and not ch.isspace():
            seen.add(stack[-1])
        i += 1
    only = next(iter(seen)) if len(seen) == 1 else None
    return None if only is None else ocolor_to_rgb(only)

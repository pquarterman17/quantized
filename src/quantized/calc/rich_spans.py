"""Colour, size, font and underline for a part of a title: the Python twin of
``frontend/src/lib/richSpans.ts``.

The tags of the app's little markup::

    <color=#cc0000>...</color>   <size=18>...</size> (points)   <font=DejaVu Serif>...</font>
    <u>...</u>

nest. They travel in a SECOND key beside the plain title (``TitleLook.rich`` on the screen side,
``rich`` on the export wire), never in the plain one: release v0.46.0 would print markup it does
not know. Both twins read ``tests/fixtures/wire/rich_spans.json``. Pure: no matplotlib here.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

__all__ = ["RICH_MAX", "Run", "parse_spans", "strip_spans"]

RICH_MAX = 600
_SIZE = (4.0, 96.0)
_TAG = re.compile(r"<(/?)(color|size|font|u)(?:=([^<>]*))?>")
_HEX = re.compile(r"#[0-9a-fA-F]{6}")
_FAMILY = re.compile(r"[\w .,()+-]{1,64}", re.ASCII)
_NUMBER = re.compile(r"\d+(\.\d+)?", re.ASCII)


@dataclass
class Run:
    """One run of text and the look it carries (an absent key keeps the title's own)."""

    text: str
    st: dict[str, Any] = field(default_factory=dict)


def _open_style(tag: str, value: str | None) -> dict[str, Any] | None:
    if tag == "u":
        return {"u": True} if value is None else None
    if value is None:
        return None
    if tag == "color":
        return {"color": value.lower()} if _HEX.fullmatch(value) else None
    if tag == "size":
        if _NUMBER.fullmatch(value) and _SIZE[0] <= float(value) <= _SIZE[1]:
            return {"pt": float(value)}
        return None
    return {"family": value} if _FAMILY.fullmatch(value) else None


def parse_spans(src: str) -> list[Run] | None:
    """The runs of ``src``, or None when it has no valid span tag or the tags do not nest."""
    if len(src) > RICH_MAX or "<" not in src:
        return None
    runs: list[Run] = []
    stack: list[tuple[str, dict[str, Any]]] = []
    last = 0
    any_tag = False

    def push(text: str) -> None:
        if not text:
            return
        st: dict[str, Any] = {}
        for _, s in stack:
            st.update(s)
        if runs and runs[-1].st == st:
            runs[-1].text += text
        else:
            runs.append(Run(text, st))

    for m in _TAG.finditer(src):
        close, tag, value = m.group(1), m.group(2), m.group(3)
        if close:
            if value is not None or not stack or stack[-1][0] != tag:
                return None
            push(src[last : m.start()])
            stack.pop()
        else:
            st = _open_style(tag, value)
            if st is None:
                continue  # an invalid tag is just text
            push(src[last : m.start()])
            stack.append((tag, st))
        any_tag = True
        last = m.end()
    if not any_tag or stack:
        return None
    push(src[last:])
    return runs or None  # tags around no text: nothing to draw, plain text


def strip_spans(src: str) -> str:
    """``src`` without its valid span tags; ``src`` itself when it has none or they do not nest."""
    runs = parse_spans(src)
    return "".join(r.text for r in runs) if runs else src

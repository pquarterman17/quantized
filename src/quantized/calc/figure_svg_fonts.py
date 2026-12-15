"""A generic family at the end of every font stack an exported SVG names.

matplotlib writes each text's ``font-family`` as the families it resolved (``'Arimo', 'DejaVu
Sans'``) and no generic one. A viewer that has neither font (a browser, Inkscape or Illustrator on
a machine without the app's fonts) then falls back to ITS default, which is usually a serif face:
the exported figure reads in Times where the screen shows Arimo. A trailing ``sans-serif`` (or
``serif`` when the first family is a serif face) makes the fallback the same kind of face.

Text written as paths (``svg_text_as_paths``) has no ``font-family`` and is not touched. Pure layer.
"""

from __future__ import annotations

import re

__all__ = ["add_generic_family"]

_STACK = re.compile(r"font-family: ([^;\"]+)")
_GENERIC = ("sans-serif", "serif", "monospace", "cursive", "fantasy")
_SERIF = ("times", "georgia", "garamond", "cambria", "palatino", "baskerville", "antiqua")


def _with_generic(match: re.Match[str]) -> str:
    stack = match.group(1).rstrip()
    names = [n.strip().strip("'\"").lower() for n in stack.split(",")]
    if any(n in _GENERIC for n in names):
        return match.group(0)
    first = names[0] if names else ""
    generic = "serif" if any(s in first for s in _SERIF) and "sans" not in first else "sans-serif"
    return f"font-family: {stack}, {generic}"


def add_generic_family(svg: bytes) -> bytes:
    """``svg`` with a generic family appended to every ``font-family`` stack that lacks one."""
    text = svg.decode("utf-8")
    if "font-family" not in text:
        return svg
    return _STACK.sub(_with_generic, text).encode("utf-8")

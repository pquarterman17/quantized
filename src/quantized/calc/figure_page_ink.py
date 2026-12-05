"""The ink of the text that stands on the page colour of "Export page".

A panel's axes keep their own face; its tick numbers, axis titles and title and the page labels
stand OUTSIDE it, on the page's background colour. With a colour of its own on the page that text
takes black or white by the colour's luminance (``cell_labels.contrast_text_color``, the cells'
rule), whatever the style's ink. A colour the user set on a text wins: it is applied after this
one (axis titles, tick labels) or marked (``own_colour``, the page labels). The screen's rule is
``frontend/src/lib/pageInk.ts``; both read ``tests/fixtures/wire/page_ink.json``.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.calc.cell_labels import contrast_text_color

__all__ = ["ink_page_labels", "page_ink", "page_ink_rc"]

_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def page_ink(background: str | None) -> str | None:
    """``"dark"`` text for a light page, ``"light"`` for a dark one; None without ``#rrggbb``."""
    if not background or not _HEX.fullmatch(background):
        return None
    r, g, b = (int(background[i : i + 2], 16) for i in (1, 3, 5))
    return "dark" if contrast_text_color(r, g, b) == "#000000" else "light"


def _hex(kind: str) -> str:
    return "#000000" if kind == "dark" else "#ffffff"


def page_ink_rc(background: str | None) -> dict[str, str]:
    """The rc keys of the text outside the axes (tick numbers, axis titles, title)."""
    kind = page_ink(background)
    if kind is None:
        return {}
    ink = _hex(kind)
    return {
        "axes.labelcolor": ink,
        "axes.titlecolor": ink,
        "xtick.labelcolor": ink,
        "ytick.labelcolor": ink,
    }


def ink_page_labels(fig: Any, background: str | None) -> None:
    """Colour the page labels that carry no colour of their own (``own_colour``)."""
    kind = page_ink(background)
    if kind is None:
        return
    for t in fig.texts:
        if t.get_gid() == "page_label" and not getattr(t, "own_colour", False):
            t.set_color(_hex(kind))

"""How long category names fit their slot: wrapped, smaller, turned, shortened.

A name is never cut while a plainer way of showing it whole exists. For the labels of one axis,
in ONE unit (``measure``, ``pitch``, ``line_height``: points here, pixels on the canvas):

1. every name no wider than its slot stays upright, whole;
2. else every name is broken at its WORD breaks into lines no wider than the slot, at most
   :data:`MAX_WRAP_LINES` of them (a word wider than the slot cannot be broken);
3. else the same at a smaller size (:data:`LABEL_SCALES`, never under its last share);
4. else turned, 45 degrees when the pitch keeps 45-degree lines a line height apart, 90 below that;
5. the caller shortens what still does not fit (an ellipsis; ``figure_page_stat`` on a page, the
   canvas's cap on screen), none dropped.

An explicit rotation or wrap of the user is never overridden. The rule is the twin of
``lib/statMarks.fitCategoryLabels`` and is pinned by ``tests/fixtures/wire/stat_label_fit.json``
(each side measures with its OWN text metrics). Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence

__all__ = [
    "LABEL_SCALES",
    "MAX_WRAP_LINES",
    "fit_category_labels",
    "split_words_keep_math",
    "wrap_to_width",
]

MAX_WRAP_LINES = 3
#: The shares of the tick font a long name may be drawn at; the last is the least readable one.
LABEL_SCALES = (1.0, 0.9, 0.8, 0.75)


def split_words_keep_math(text: str) -> list[str]:
    """Split on spaces like ``text.split(" ")``, except a raw ``$...$`` span
    -- even one containing a space -- is kept as ONE token, so the greedy
    packer can never break it across two lines. An odd number of ``$`` (no
    genuine closed span) falls back to a plain split, mirroring
    ``safe_mathtext_label``'s own "odd count -> literal, not math" reading."""
    if text.count("$") % 2 == 1:
        return text.split(" ")
    words: list[str] = []
    cur = ""
    in_math = False
    for ch in text:
        if ch == "$":
            in_math = not in_math
            cur += ch
        elif ch == " " and not in_math:
            words.append(cur)
            cur = ""
        else:
            cur += ch
    words.append(cur)
    return words


def wrap_to_width(
    text: str, measure: Callable[[str], float], width: float, max_lines: int = MAX_WRAP_LINES,
) -> list[str] | None:
    """``text`` broken at its word breaks into lines no wider than ``width`` (as ``measure``), or
    ``None`` when a single word is wider than that or more than ``max_lines`` lines are needed.
    Greedy: a word joins the current line while the line stays within ``width``. Never cuts."""
    lines: list[str] = []
    cur = ""
    for word in split_words_keep_math(text):
        if not word:
            continue
        if measure(word) > width:
            return None
        trial = f"{cur} {word}" if cur else word
        if cur and measure(trial) > width:
            lines.append(cur)
            cur = word
        else:
            cur = trial
    if cur:
        lines.append(cur)
    if not lines:
        lines = [""]
    return lines if len(lines) <= max_lines else None


def fit_category_labels(
    labels: Sequence[str],
    rotation: int,
    wrap: bool,
    measure: Callable[[str], float],
    pitch: float,
    line_height: float,
) -> tuple[int, bool, float]:
    """``(rotation, wrap, scale)`` for these tick labels (module doc). ``wrap`` means: break every
    name at its word breaks to ``pitch / scale`` (:func:`wrap_to_width`, which cannot fail for it);
    ``scale`` is the share of the tick font to draw at. An explicit ``rotation`` or ``wrap`` is the
    caller's and comes back untouched at scale 1."""
    if rotation or wrap:
        return rotation, wrap, 1.0
    if not labels or max(measure(s) for s in labels) <= pitch:
        return 0, False, 1.0
    for scale in LABEL_SCALES:
        if all(wrap_to_width(s, measure, pitch / scale) is not None for s in labels):
            return 0, True, scale
    return (45 if pitch >= line_height * math.sqrt(2) else 90), False, 1.0

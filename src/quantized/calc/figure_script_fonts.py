"""Chinese, Japanese and Korean text in an exported figure: a font that has the characters.

The figure faces (Arimo, DejaVu, a journal's Times or Helvetica) hold no CJK glyphs, and matplotlib
draws an empty box for each character it cannot find. The screen has no such problem: a browser
looks through every installed font. :func:`add_script_fonts` gives each text that holds such
characters one more family at the END of its own list, the first installed one that has them, so its
Latin letters and numbers keep the figure's face (matplotlib falls back per character).

A figure without such text is not touched, so it is written byte for byte as before. Where no
installed font has the characters the text is left as it is and the export's warnings say so. The
same is said of a label with ``$...$`` math: matplotlib sets the whole label with one font there, so
a family at the end of the list is not asked.

Pure layer: matplotlib artists in, their font family changed.
"""

from __future__ import annotations

import re
from functools import lru_cache
from typing import Any

from matplotlib.cbook import is_math_text
from matplotlib.font_manager import FontProperties, findfont, get_font
from matplotlib.text import Text

from quantized.calc.figure_fonts import installed_font_families
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["CANDIDATES", "add_script_fonts", "family_for"]

#: Families with CJK glyphs, in preference order: sans faces first (Windows, macOS, Linux).
CANDIDATES = (
    "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC",
    "Source Han Sans SC", "WenQuanYi Micro Hei", "WenQuanYi Zen Hei", "Heiti SC", "STHeiti",
    "Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", "Meiryo", "MS Gothic",
    "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans CJK KR", "NanumGothic",
    "SimHei", "SimSun", "Arial Unicode MS", "Droid Sans Fallback",
)  # fmt: skip
_FIRST = 0x2E80  # CJK radicals: below it the figure faces have the letters
_BLOCKS = ((0x2E80, 0x9FFF), (0xAC00, 0xD7AF), (0xF900, 0xFAFF), (0xFE30, 0xFE4F),
           (0xFF00, 0xFFEF), (0x20000, 0x3FFFF))  # fmt: skip


def _script_chars(text: str) -> frozenset[int]:
    codes = {ord(c) for c in text if ord(c) >= _FIRST}
    return frozenset(c for c in codes if any(lo <= c <= hi for lo, hi in _BLOCKS))


@lru_cache(maxsize=256)
def family_for(chars: frozenset[int]) -> str | None:
    """The first installed candidate that has every one of ``chars``, else the one with the most
    of them, else ``None``."""
    have = set(installed_font_families())
    best: tuple[int, str] | None = None
    for name in CANDIDATES:
        if name not in have:
            continue
        try:
            font = get_font(findfont(FontProperties(family=[name]), fallback_to_default=False))
            n = sum(1 for c in chars if font.get_char_index(c))
        except (OSError, RuntimeError, ValueError):
            continue
        if n == len(chars):
            return name
        if n and (best is None or n > best[0]):
            best = (n, name)
    return best[1] if best else None


def _missing(text: Text, chars: frozenset[int]) -> frozenset[int]:
    """The characters none of the text's own families has."""
    left = set(chars)
    for name in text.get_fontfamily():
        try:
            font = get_font(findfont(FontProperties(family=[name]), fallback_to_default=False))
        except (OSError, RuntimeError, ValueError):
            continue
        left = {c for c in left if not font.get_char_index(c)}
    return frozenset(left)


def _missing_in_math(text: Text) -> bool:
    """Whether a label with ``$...$`` math holds a CJK character that is drawn as an empty box:
    one between the dollars (the math fonts have none), or one the label's one text font lacks."""
    parts = re.split(r"(?<!\\)\$", text.get_text())
    if any(_script_chars(p) for p in parts[1::2]):
        return True
    font = get_font(findfont(text.get_fontproperties()))
    return any(not font.get_char_index(c) for p in parts[::2] for c in _script_chars(p))


def _texts(fig: Any) -> list[Text]:
    for ax in fig.axes:  # a tick label holds its text only once its axis has placed its ticks
        for name in getattr(ax, "_axis_map", {}):
            try:
                getattr(ax, f"{name}axis").get_ticklabels(which="both")
            except Exception:  # noqa: S112 - an axis that cannot place ticks has no labels to fix
                continue
    return list(fig.findobj(Text))


def _has_cjk(fig: Any) -> bool:
    """Whether any text or typed tick name holds CJK, without asking an axis to place its ticks
    (that is not neutral: a plain figure must stay as it is)."""
    names = [t.get_text() for t in fig.findobj(Text)]
    for ax in fig.axes:
        for which in getattr(ax, "_axis_map", {}):
            axis = getattr(ax, f"{which}axis")
            names += [str(v) for v in getattr(axis.get_major_formatter(), "seq", ())]
    return any(_script_chars(n) for n in names)


def add_script_fonts(fig: Any) -> None:
    """Give every text of ``fig`` that holds CJK characters a family that has them (module doc)."""
    if not _has_cjk(fig):
        return
    unread = math = False
    for text in _texts(fig):
        if text.get_parse_math() and is_math_text(text.get_text()):
            math = math or _missing_in_math(text)
            continue
        need = _missing(text, _script_chars(text.get_text()))
        if not need:
            continue
        name = family_for(need)
        if name is None:
            unread = True
            continue
        text.set_fontfamily([*text.get_fontfamily(), name])
    if unread:
        note_figure_warning(
            "No installed font has the Chinese, Japanese or Korean characters of this figure; "
            "they are drawn as empty boxes."
        )
    if math:
        note_figure_warning(
            "A label has both math between $ signs and Chinese, Japanese or Korean characters; the "
            "characters are drawn as empty boxes. Type the math as plain characters, such as "
            "cm\u207b\u00b9, or leave them out of that label."
        )

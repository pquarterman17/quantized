"""The lines of a legend that name no plot (F-1611).

A legend text may hold plain lines besides its ``\\l(n)`` entries: a heading above them
("Doppler Shift"), a condition under them ("P = 1 kN"), or the second line of a caption. The
dense caption reader (``opju_text_frames``) refused such a legend whole, and every plot took its
column name.

* A line indented by two blanks or more under an entry continues that entry's caption.
* Other plain lines above the first entry, or below the last, become the legend's title: the app
  has one place for legend text without a symbol, above the rows (as the routed scan already
  does, ``figure_text._parse_legend_title``).
* Anything else (a plain line between two entries, an escape the sanitiser cannot draw, a heading
  that holds a reference such as ``%(1)``, which only an entry's caption resolves) leaves the
  legend as it was, so it still reads nothing.

Pure library: lines in, lines and a title out.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

from quantized.io.origin_project.figure_text import _unwrapped
from quantized.io.origin_project.origin_richtext import clean_richtext

__all__ = ["split_plain_lines"]


def split_plain_lines(
    lines: Sequence[str], plain: Callable[[str], bool]
) -> tuple[list[str], str]:
    """``(entry lines, title)``; ``lines`` and ``""`` when there is nothing provable to split.
    ``plain`` says whether the sanitiser draws a line as Origin does."""
    unchanged = list(lines), ""
    entries: list[str] = []
    above: list[str] = []
    below: list[str] = []
    for line in _unwrapped(lines):
        if not line.strip():
            continue
        if "\\l(" in line:
            if below or not line.lstrip().startswith("\\l("):
                return unchanged
            entries.append(line)
        elif entries and not below and line.startswith("  "):
            if not plain(line.strip()):
                return unchanged
            entries[-1] = f"{entries[-1].rstrip()} {line.strip()}"
        elif plain(line.strip()) and "%(" not in line:
            (below if entries else above).append(line.strip())
        else:
            return unchanged
    if not entries:
        return unchanged
    title = "\n".join(t for s in above + below if (t := clean_richtext(s).strip()))
    return entries, title

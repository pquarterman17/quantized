"""The lines a legend's names take in a given width, by arithmetic.

Every word is measured once, at one text size: a width in points grows with the text. How high and
wide a box gets in other columns, at another size or in more room is then a sum, not a layout.

Pure layer: matplotlib objects in.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence
from typing import Any

from quantized.calc.figure_label_fit import split_words_keep_math
from quantized.calc.figure_legend_look import column_sizes
from quantized.heavy_import import heavy_imports

__all__ = ["Lines", "lines_of", "wrap_name"]

_HYPHEN = re.compile(r"(?<=\w-)(?=[^\W\d_])")  # where a browser breaks a word
_SPACING = 1.2  # of two lines of one name: matplotlib's own


def _parts(name: str) -> list[tuple[str, bool]]:
    """``name`` in the pieces a line may end after, and whether a space goes before each. Math is
    one piece."""
    return [
        (part, k == 0 and i > 0)
        for i, word in enumerate(split_words_keep_math(name))
        for k, part in enumerate([word] if "$" in word else _HYPHEN.split(word))
    ]


def wrap_name(name: str, width: float, measure: Callable[[str], float]) -> str:
    """``name`` broken after a space or a hyphen into lines no wider than ``width``. A piece wider
    than ``width`` stays whole."""
    lines, now, wide = [], "", 0.0
    for part, spaced in _parts(name):
        more = measure(part)
        gap = measure(" ") if spaced else 0.0
        if now and wide + gap + more > width:
            lines.append(now)
            now, wide = part, more
        else:
            now, wide = now + (" " if spaced and now else "") + part, wide + gap + more
    return "\n".join([*lines, now])


def _shares(widths: Sequence[float], room: float) -> list[float]:
    """``room`` shared by columns of these ``widths``: a narrow one takes what it needs."""
    out, left = [0.0] * len(widths), room
    for k, i in enumerate(sorted(range(len(widths)), key=lambda i: widths[i])):
        out[i] = min(widths[i], left / (len(widths) - k))
        left -= out[i]
    return out


class Lines:
    """The names of one legend, whole, and what their words measure."""

    def __init__(self, legend: Any, rend: Any) -> None:
        self.legend, self.rend = legend, rend
        self.whole: dict[str, str] = {}  # a name as wrapped: as it was given
        self._at = float(legend._fontsize)
        self._fonts: dict[Any, Callable[[str], float]] = {}
        self._need: dict[tuple[Any, str, bool], tuple[float, float]] = {}
        self._cut: dict[str, list[tuple[str, bool]]] = {}
        self._line: tuple[float, float] | None = None

    def name(self, text: Any) -> str:
        return self.whole.get(text.get_text(), str(text.get_text()))

    def _probe(self, font: Any, line: str) -> Any:
        with heavy_imports("matplotlib.text"):
            from matplotlib.text import Text
        probe = Text(0, 0, line, fontproperties=font)
        probe.set_figure(self.legend.figure)
        return probe.get_window_extent(self.rend)

    def measure(self, text: Any) -> Callable[[str], float]:
        """The width of a piece of ``text``'s name, in pixels for each point of legend text."""
        share = round(float(text.get_fontsize()) / float(self.legend._fontsize), 3)
        key = (*text.get_fontfamily(), text.get_fontweight(), text.get_fontstyle(), share)
        if key in self._fonts:
            return self._fonts[key]
        font, wide = text.get_fontproperties().copy(), {"": 0.0}
        font.set_size(self._at * share)
        ends = float(self._probe(font, "xx").width)

        def width(piece: str) -> float:
            if piece not in wide:  # between two letters, so that a space has a width as well
                whole = float(self._probe(font, f"x{piece}x").width)
                wide[piece] = (whole - ends) / self._at
            return wide[piece]

        self._fonts[key] = width
        return width

    def parts(self, text: Any) -> list[tuple[str, bool]]:
        name = self.name(text)
        if name not in self._cut:
            self._cut[name] = _parts(name)
        return self._cut[name]

    def _needs(self, text: Any) -> tuple[float, float]:
        """The width of ``text``'s name in one line, and of its longest piece, at one point."""
        measure, runs = self.measure(text), text.get_alpha() == 0.0
        key = (measure, self.name(text), runs)
        got = self._need.get(key)
        if got is None:
            parts = [(measure(p), measure(" ") if s else 0.0) for p, s in self.parts(text)]
            wide = sum(p + gap for p, gap in parts)
            # its runs are drawn over it in one line
            got = wide, wide if runs else max((p for p, _ in parts), default=0.0)
            self._need[key] = got
        return got

    def _count(self, text: Any, width: float) -> int:
        """In how many lines ``text``'s name is written in ``width`` (at one point of text)."""
        if text.get_alpha() == 0.0:
            return 1
        measure, lines, now = self.measure(text), 1, 0.0
        for part, spaced in self.parts(text):
            more, gap = measure(part), measure(" ") if spaced else 0.0
            if now and now + gap + more > width:
                lines, now = lines + 1, more
            else:
                now += gap + more
        return lines

    def columns(self, size: float, ncol: int, most: float) -> list[tuple[list[Any], float]]:
        """The names of each of ``ncol`` columns and the width each column's names have, so that
        the box is ``most`` pixels wide at ``size`` points, or as wide as its longest words."""
        leg, em = self.legend, size * self.legend.figure.dpi / 72.0
        texts, out, at = leg.get_texts(), [], 0
        for rows in column_sizes(len(texts), ncol):
            out.append(texts[at:at + rows])
            at += rows
        room = most - em * (2 * leg.borderpad + (len(out) - 1) * leg.columnspacing
                            + len(out) * (leg.handlelength + leg.handletextpad))
        needs = [[self._needs(t) for t in col] for col in out]
        wide = [size * max((n[0] for n in col), default=0.0) for col in needs]
        return [
            (col, max(share, size * max((n[1] for n in need), default=0.0)))
            for col, need, share in zip(out, needs, _shares(wide, room), strict=True)
        ]

    def _high(self, lines: int, size: float) -> float:
        """The height of a name of so many lines."""
        if self._line is None:
            font = self.legend.prop.copy()
            font.set_size(self._at)
            one, two = (float(self._probe(font, t).height) / self._at for t in ("lp", "lp\nlp"))
            self._line = one, two - one
        return size * (self._line[0] + (lines - 1) * self._line[1])

    def box(self, size: float, ncol: int, most: float) -> tuple[float, float]:
        """The width and height the box gets at ``size`` points in ``ncol`` columns with its names
        wrapped to ``most`` pixels (infinite: not wrapped)."""
        leg, em = self.legend, size * self.legend.figure.dpi / 72.0
        cols = self.columns(size, ncol, most)
        wide = em * (2 * leg.borderpad + (len(cols) - 1) * leg.columnspacing
                     + len(cols) * (leg.handlelength + leg.handletextpad))
        high = 0.0
        for texts, room in cols:
            wide += min(room, max((size * self._needs(t)[0] for t in texts), default=0.0))
            rows = sum(self._high(self._count(t, room / size + 1e-6), size) for t in texts)
            high = max(high, rows + (len(texts) - 1) * em * leg.labelspacing)
        title = leg.get_title()
        if title.get_visible() and title.get_text():
            room = most - 2 * em * leg.borderpad
            high += em * leg.labelspacing + float(title.get_fontsize()) / float(
                leg._fontsize) * self._high(self._count(title, room / size), size)
        return wide, high + 2 * em * leg.borderpad

    def wrap(self, size: float, ncol: int, most: float) -> None:
        """Write the names in the lines they take in a box ``most`` pixels wide."""
        for texts, room in self.columns(size, ncol, most):
            for text in texts:
                self._write(text, room / size)
        title = self.legend.get_title()
        if title.get_visible() and title.get_text():
            em = size * self.legend.figure.dpi / 72.0
            self._write(title, (most - 2 * em * self.legend.borderpad) / size)

    def _write(self, text: Any, width: float) -> None:
        full = self.name(text)
        if text.get_alpha() != 0.0:
            text.set_text(wrap_name(full, width + 1e-6, self.measure(text)))
            self.whole[text.get_text()] = full

    def unwrap(self) -> None:
        for text in (*self.legend.get_texts(), self.legend.get_title()):
            text.set_text(self.name(text))


def lines_of(legend: Any, rend: Any) -> Lines:
    """The measured names of ``legend``, kept with it."""
    lines = legend.__dict__.get("_qz_lines")
    if lines is None:
        lines = legend._qz_lines = Lines(legend, rend)
    return lines  # type: ignore[no-any-return]

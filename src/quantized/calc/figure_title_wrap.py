"""Breaking a title into lines (or cutting its end) without losing a word on the way.

* :func:`wrap_title` breaks at the title's natural breaks (``", "``, ``"; "``), else its spaces,
  into lines no wider than a given width.
* :func:`wrap_lines` the same, but with at most ``n`` lines: the narrowest width that gives that
  many.
* :func:`cut_end` the title's END replaced by an ellipsis, the last resort of the title fit.

A title with math (``$``) or a typed line break is never broken or cut. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable

__all__ = ["ELLIPSIS", "cut_end", "wrap_lines", "wrap_title"]

ELLIPSIS = "…"


def _greedy(
    units: list[str], glue: str, width: float, measure: Callable[[str], float]
) -> list[str]:
    lines: list[str] = []
    cur = ""
    for u in units:
        trial = f"{cur}{glue}{u}" if cur else u
        if cur and measure(trial) > width:
            lines.append(cur)
            cur = u
        else:
            cur = trial
    lines.append(cur)
    return lines


def wrap_title(text: str, width: float, measure: Callable[[str], float]) -> str:
    """``text`` broken into lines no wider than ``width`` (as ``measure(line)`` reads it): at
    its ``", "`` / ``"; "`` breaks when every part fits, else at its spaces. A word wider than
    ``width`` stays whole. Math (``$``) and typed line breaks are left alone."""
    if "$" in text or "\n" in text:
        return text
    for sep in (", ", "; "):
        parts = text.split(sep)
        if len(parts) > 1 and all(measure(p) <= width for p in parts):
            marked = [p + sep.rstrip() for p in parts[:-1]] + [parts[-1]]
            return "\n".join(_greedy(marked, " ", width, measure))
    return "\n".join(_greedy(text.split(" "), " ", width, measure))


def wrap_lines(text: str, n: int, width: float, measure: Callable[[str], float]) -> str:
    """``text`` in at most ``n`` lines, none narrower-bound than ``width`` needs: the lines are as
    short as ``width`` allows, and ``width`` grows (5 % a step) until ``n`` lines are enough."""
    if "$" in text or "\n" in text or n <= 1:
        return text
    w = max(width, 1.0)
    out = wrap_title(text, w, measure)
    for _ in range(80):
        if out.count("\n") + 1 <= n:
            return out
        w *= 1.05
        out = wrap_title(text, w, measure)
    return text


def cut_end(text: str, keep: int) -> str:
    """The first ``keep`` characters of ``text`` and an ellipsis (a trailing separator dropped)."""
    if keep >= len(text):
        return text
    return text[: max(keep, 1)].rstrip(" ,;:-(") + ELLIPSIS

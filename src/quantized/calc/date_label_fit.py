"""Readable labels on a date axis: the twin of ``frontend/src/lib/dateLabelFit.ts``.

The ticks never move; only the text is chosen, in this order, stopping at the first that fits
(a label fits when it clears its neighbour by one character): the labels as they are; when they
are automatic and every tick lies at a whole day, month or year, a shorter form with the year
only on the first label and where it changes; then every 2nd, 5th, 10th ... label of the same
text, the rest blank. A label the user typed, or a date format the user chose (``auto`` false),
keeps its form and is only thinned.

Pinned to the screen by ``tests/fixtures/wire/date_labels.json`` (written by the screen's vitest).
Pure: no matplotlib here (``figure_ticks`` measures the text and calls this).
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence

from quantized.calc.date_tick_text import date_tick_texts, iso

__all__ = ["fit_date_labels", "short_date_labels"]

_STEPS = (2, 5, 10, 20, 50, 100, 200, 500, 1000)


def short_date_labels(ticks: Sequence[float]) -> list[str] | None:
    """The shorter form of ``ticks`` (axis order) when every one is at a whole day, else None: the
    year only on the first label and where it changes."""
    s = [iso(t) for t in ticks]
    if not s or any(x is None or t % 86_400 for x, t in zip(s, ticks, strict=True)):
        return None
    stamps = [x or "" for x in s]
    years = all(x[5:10] == "01-01" for x in stamps)
    months = all(x[8:10] == "01" for x in stamps)
    out: list[str] = []
    before = ""
    for x in stamps:
        show = x[:4] != before
        before = x[:4]
        if years:
            out.append(x[:4])
        elif months:
            out.append(x[:7] if show else x[5:7])
        else:
            out.append(x[:10] if show else x[5:10])
    return out


def fit_date_labels(
    ticks: Sequence[float],
    full: Sequence[str | None],
    auto: bool,
    size: Callable[[str], float],
    pos: Callable[[float], float],
    gap: float,
    mode: str = "datetime",
    span: tuple[float, float] | None = None,
) -> list[str | None]:
    """The labels of ``ticks`` (module docstring); ``size``: a label's extent along the axis;
    ``span``: where text may be (the figure), a label that would cross it is left out."""
    got = _thin(ticks, full, auto, size, pos, gap, mode)
    lo, hi = span if span is not None else (-math.inf, math.inf)
    return [
        None
        if g is not None and (pos(t) - size(g) / 2 < lo or pos(t) + size(g) / 2 > hi)
        else g
        for t, g in zip(ticks, got, strict=True)
    ]


def _rank(t: float) -> int:
    """How much a tick is a boundary of the calendar: January 1st 16, the first of a month 4, a
    midnight 1, anything else 0."""
    s = iso(t)
    if s is None or t % 86_400:
        return 0
    return 16 if s[5:10] == "01-01" else 4 if s[8:10] == "01" else 1


def _phase(ticks: Sequence[float], step: int) -> int:
    """Which of every ``step`` ticks keeps its label: the one that labels the most calendar
    boundaries (midnights, firsts of months, Januaries); the first on a tie."""
    ranks = [_rank(t) for t in ticks]
    scores = [sum(r for k, r in enumerate(ranks) if k % step == o) for o in range(step)]
    return scores.index(max(scores))


def _thin(
    ticks: Sequence[float],
    full: Sequence[str | None],
    auto: bool,
    size: Callable[[str], float],
    pos: Callable[[float], float],
    gap: float,
    mode: str = "datetime",
) -> list[str | None]:
    """The labels of ``ticks`` (module docstring); ``size``: a label's extent along the axis."""
    order = sorted(
        (
            (t, i)
            for i, t in enumerate(ticks)
            if math.isfinite(t) and full[i] is not None and full[i] != ""
        ),
        key=lambda p: p[0],
    )

    def out(shown: Sequence[int], text: Callable[[int], str | None]) -> list[str | None]:
        r: list[str | None] = [None] * len(ticks)
        for k in shown:
            r[order[k][1]] = text(k)
        return r

    def fits(labels: Sequence[str | None], shown: Sequence[int]) -> bool:
        for a in range(1, len(shown)):
            i, j = order[shown[a - 1]], order[shown[a]]
            li, lj = labels[i[1]] or "", labels[j[1]] or ""
            if abs(pos(j[0]) - pos(i[0])) < (size(li) + size(lj)) / 2 + gap:
                return False
        return True

    all_k = list(range(len(order)))
    as_is = out(all_k, lambda k: full[order[k][1]])
    if fits(as_is, all_k):
        return list(full)
    short = short_date_labels([o[0] for o in order]) if auto else None
    if short is not None:
        with_short = out(all_k, lambda k: short[k])
        if fits(with_short, all_k):
            return with_short
    for step in _STEPS:
        keep = _phase([o[0] for o in order], step)
        shown = [k for k in all_k if k % step == keep]
        left = [order[k][0] for k in shown]
        sub = (
            (short_date_labels(left) or [x or "" for x in date_tick_texts(left, mode)])
            if auto
            else None
        )

        def text(k: int, shown: list[int] = shown, sub: list[str] | None = sub) -> str | None:
            return sub[shown.index(k)] if sub is not None else full[order[k][1]]

        labels = out(shown, text)
        if len(shown) <= 1 or fits(labels, shown):
            return labels
    return out([0], lambda k: full[order[k][1]])

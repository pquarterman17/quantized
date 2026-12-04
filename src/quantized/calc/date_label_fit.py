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
from datetime import UTC, datetime

__all__ = ["fit_date_labels", "short_date_labels"]

_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
_STEPS = (2, 5, 10, 20, 50, 100, 200, 500, 1000)


def short_date_labels(ticks: Sequence[float]) -> list[str] | None:
    """The shorter form of ``ticks`` (axis order) when every one is at a whole day, else None."""
    try:
        d = [datetime.fromtimestamp(t, tz=UTC) for t in ticks]
    except (OSError, OverflowError, ValueError):
        return None
    if not d or any(x.hour or x.minute or x.second or x.microsecond for x in d):
        return None
    years = all(x.month == 1 and x.day == 1 for x in d)
    months = all(x.day == 1 for x in d)
    out: list[str] = []
    before = -1
    for x in d:
        show = x.year != before
        before = x.year
        mon = _MONTHS[x.month - 1]
        if years:
            out.append(str(x.year))
        elif months:
            out.append(f"{mon} {x.year}" if show else mon)
        else:
            day = f"{mon} {x.day:02d}"
            out.append(f"{day}, {x.year}" if show else day)
    return out


def fit_date_labels(
    ticks: Sequence[float],
    full: Sequence[str | None],
    auto: bool,
    size: Callable[[str], float],
    pos: Callable[[float], float],
    gap: float,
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
        shown = [k for k in all_k if k % step == 0]
        sub = short_date_labels([order[k][0] for k in shown]) if auto else None

        def text(k: int, shown: list[int] = shown, sub: list[str] | None = sub) -> str | None:
            return sub[shown.index(k)] if sub is not None else full[order[k][1]]

        labels = out(shown, text)
        if len(shown) <= 1 or fits(labels, shown):
            return labels
    return out([0], lambda k: full[order[k][1]])

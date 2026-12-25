"""Which plot NUMBER each drawn curve of a ``.opju`` layer is, so which caption it gets (F-1561).

``\\l(n)`` and ``%(n)`` in a legend count every plot of the layer as Origin's plot list does: a
hidden plot, an error-bar plot, a plot the app leaves out and a column plotted a second time all
have a number. The curve list holds each drawn column once, so a caption is never found by the
curve's position. The curve reader therefore notes every plot in layer order (``plots``): a
:class:`Key` for one it reads, a :class:`Key` marked ``spare`` for one written in another form
beside a token of the same column (``Figure2-c`` ``Graph2``: column D hidden as plot 2 and drawn
as plot 3), ``None`` for one whose column it cannot name.

A token of an unknown column in an unusual form is a function or matrix plot after the first plot
(7 trailing ones of the corpus, all in Origin's list: ``SOP_meas`` ``Graph70``). BEFORE the first
plot it may be one (1 layer) or a false match of the token pattern (1 layer, ``ResourceRatio``
``Graph5``), so it is counted or not by the highest number the legend names; where that decides
nothing the numbers are not known: no caption is read (each curve keeps its own column name) and
the figure says ``legend_unmatched``. A legend may name more plots than the layer has (stale
entries, Origin draws none): they are ignored.

Pure library: bytes and lists in, lists out.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any, NamedTuple

from quantized.io.origin_project.opju_curve_sheets import without_captions
from quantized.io.origin_project.opju_curve_token_x import HIDDEN_IN_ORIGIN, token_hidden

__all__ = [
    "UNMATCHED",
    "Key",
    "Numbered",
    "curve_numbers",
    "number_plots",
    "plot_key",
    "settle",
    "spare",
]

UNMATCHED = "legend_unmatched"  # figure: its legend could not be matched to its curves
_CODE = re.compile(r"%\((\d+)(?=[,)])")


class Key(tuple[str, str, str]):
    """A plot's ``(book or sheet, y, sheet)``, with its column id, whether Origin hides it and
    whether the curve reader passed it by (``spare``). Equal to the plain tuple."""

    cid: int
    hidden: bool
    spare: bool

    def __new__(
        cls, key: Sequence[str], cid: int = -1, hidden: bool = False, spare: bool = False
    ) -> Key:
        self = super().__new__(cls, key)
        self.cid, self.hidden, self.spare = cid, hidden, spare
        return self


class _Spare(NamedTuple):
    cid: int
    hidden: bool
    odd: bool  # an unknown column in an unusual form


_LEADING = "leading"  # such a token before the first plot: a plot or not


def spare(
    plots: list[Any], b: bytes, m: re.Match[bytes], cid: int, named: bool, shipped: bool
) -> None:
    """Note a token the curve reader passes by: it is still a plot Origin numbers."""
    plots.append(_Spare(cid, token_hidden(b, m.start() + 3), not (named or shipped)))


def plot_key(
    seen: Mapping[Any, int],
    curves: Sequence[Mapping[str, Any]],
    key: tuple[str, ...],
    x: str,
    recorded: bool,
) -> tuple[str, ...]:
    """The key of a plot of ``key`` = (book, Y, sheet). A column plotted again is the same curve,
    unless both records name their own X and the two differ: then it is a curve of its own
    (F-1664: ``glass Epoxy`` ``Graph3`` plots ``I`` against ``J`` and against ``K``). A record
    naming the column itself is no curve (a Pareto line's percent labels, plot type 232)."""
    first = seen.get(key)
    if first is None or not recorded or x == key[1] or not curves[first].get("xRecorded"):
        return key
    return key if curves[first]["x"] == x else (*key, x)


def settle(plots: list[Any]) -> None:
    """Give every passed-by plot the key of the read plot of the same column, ``None`` if none."""
    by_cid = {p.cid: p for p in plots if isinstance(p, Key)}
    counted = False
    for i, p in enumerate(plots):
        if isinstance(p, _Spare):
            known = by_cid.get(p.cid)
            if known:
                plots[i] = Key(known, p.cid, p.hidden, spare=True)
            else:
                plots[i] = _LEADING if p.odd and not counted else None
        counted = counted or plots[i] != _LEADING


def curve_numbers(plots: Sequence[Any]) -> list[int]:
    """The 0-based plot number of each curve of the reader's (deduplicated) curve list: the plot
    of that column that Origin SHOWS, the one the reader read before a passed-by one."""
    order: dict[Any, None] = {}
    for p in plots:
        if isinstance(p, tuple) and not getattr(p, "spare", False):
            order.setdefault(p)
    out = []
    for key in order:
        mine = [(i, p) for i, p in enumerate(plots) if p == key]
        mine.sort(key=lambda x: (getattr(x[1], "hidden", False), getattr(x[1], "spare", False)))
        out.append(mine[0][0])
    return out


class Numbered(NamedTuple):
    gone: set[int]  # 0-based plot numbers no kept curve uses
    by_curve: list[str]  # the caption of each curve of the reader's list, omitted ones too
    labels: list[str]  # the captions of the kept curves
    notes: list[dict[str, str]]  # plots Origin hides that the curve list does not mention
    fields: dict[str, Any]  # ``{UNMATCHED: True}``, ``legend_unlisted``, or nothing
    numbers: Sequence[int] = ()  # the 0-based plot number of each curve of the reader's list


def number_plots(
    plots: Sequence[Any],
    omitted: Sequence[tuple[int, dict[str, str]]],
    labels: Sequence[str],
    curves: Sequence[dict[str, Any]],
) -> Numbered:
    """The captions of a layer's kept curves by plot number. ``labels``: dense over plot numbers.
    ``omitted``: ``(curve index, note)`` of the curves left out. With no plot list (another reader
    took the layer, and reads every plot) the curve index is the plot number."""
    left = {i for i, _ in omitted}
    if not plots:
        gone = set(left)
        return Numbered(gone, list(labels), without_captions(labels, gone), [], {})
    lead = sum(p == _LEADING for p in plots)
    if lead:
        top = len(labels)
        if top == len(plots) - lead:
            plots = plots[lead:]
        elif top and top != len(plots):
            return Numbered(set(range(top)), [], [], [], {UNMATCHED: True})
    numbers = curve_numbers(plots)
    of = {plots[n]: n for n in numbers}

    def shown(m: re.Match[str]) -> str:  # %(n) of another plot of a drawn column: its number
        n = int(m.group(1)) - 1
        key = plots[n] if 0 <= n < len(plots) and isinstance(plots[n], tuple) else None
        return f"%({of[key] + 1}" if key is not None and key in of else m.group(0)

    dense = [_CODE.sub(shown, t) for t in labels]
    gone = set(range(len(plots))) - {n for i, n in enumerate(numbers) if i not in left}
    by_curve = [dense[n] if n < len(dense) else "" for n in numbers]
    named = [*curves, *(note for _, note in omitted)]
    notes = []
    for i, p in enumerate(plots):
        if getattr(p, "spare", False) and p.hidden and i not in numbers:
            x = next((c.get("x", "") for c in named if (c.get("book"), c.get("y")) == p[:2]), "")
            book = str(p[0]).partition("@")[0]
            notes.append(
                {"book": book, "x": str(x), "y": p[1], "recorded": p[0], "reason": HIDDEN_IN_ORIGIN}
            )
    kept = without_captions(dense, gone)
    drawn = len(numbers) - len(left & set(range(len(numbers))))
    fields: dict[str, Any] = {}
    if drawn and any(dense) and not any(kept[:drawn]):  # it names only plots not drawn
        fields = {"legend_unlisted": list(range(drawn))}
    return Numbered(gone, by_curve, kept, notes, fields, numbers)

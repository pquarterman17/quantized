"""The fit of a plot title that holds the user's own line breaks.

A title that collides with nothing, lies on the page and takes at most a third of the height of
the page (of its panel, on a figure page) is left exactly as it is. Else, in this order: a
little smaller with the typed lines whole (down to :data:`NEAR` of its size); long lines broken
at spaces, in balanced halves, at the largest size that collides with nothing. No typed line is
dropped. A title that would touch a panel letter is lifted above the letter's line; the letter
stays as it is. Only at :data:`MIN_TYPED_PT` may a line be cut, with an ellipsis; only on
a figure page are the last lines left out, rather than let the plot vanish. A line with math
(``$``) is never broken or cut: the title goes on shrinking until it fits. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from matplotlib.figure import Figure
from matplotlib.text import Text
from matplotlib.transforms import ScaledTranslation

from quantized.calc.figure_title_score import title_artists
from quantized.calc.figure_title_wrap import ELLIPSIS, cut_end, wrap_lines, wrap_title

__all__ = [
    "MIN_MATH_PT",
    "MIN_TYPED_PT",
    "PAGE_SHARE",
    "fewer_lines",
    "fit_typed",
    "letters_of",
    "lift_clear",
    "lift_title",
    "panel_high",
    "settle_lifts",
    "size_typed_titles",
    "typed_room",
]

PAGE_SHARE = 1 / 3  # the most of the page (or panel) height a typed title takes
PLOT_SHARE = 0.85  # the share of the page width a plot has, before it is laid out
NEAR = 0.8  # a size this close to the asked one is preferred over a new line break
SHORT = 5  # a word this short is not left on a line of its own
MIN_TYPED_PT = 6.0  # below this a line is cut rather than shrunk
MIN_MATH_PT = 2.0  # a math line cannot be cut, so it may shrink past that
STEP = 0.92
NARROW = 0.75  # a frame narrower than this share of the page around it is no measure for a line
KEPT = 0.86  # the share of its height a frame keeps when the lifts are measured again
PAGE_AIR = 3.0  # points a line broken to the page's width stays off its edges

Measure = Callable[[str], float]


def panel_high(fig: Figure, ax: Any) -> float:
    """The most a title of ``ax`` may take: a third of its grid cell's height, or of the page."""
    spec = ax.get_subplotspec()
    if spec is None:  # a frame placed by hand: its panel is a little taller than the frame
        share = min(1.0, ax.get_position().height * 1.3) if len(fig.axes) > 1 else 1.0
    else:
        share = len(spec.rowspan) / spec.get_gridspec().nrows
    return float(fig.bbox.height * share * PAGE_SHARE)


def typed_room(fig: Figure, rend: Any, ax: Any, room: float) -> float:
    """The width a typed line of ``ax``'s title is broken to: ``room`` (its frame's width), but
    in a frame much narrower than the page (a polar plot, a wide legend beside it) the width the
    page has around the frame's middle, where the title is centred."""
    box = ax.get_window_extent(rend)
    middle = (box.x0 + box.x1) / 2
    free = 2 * min(middle, fig.bbox.width - middle) - 2 * PAGE_AIR * fig.dpi / 72
    return float(free if room < NARROW * free else room)


def settle_lifts(fig: Figure, rend: Any, typed: Sequence[int]) -> None:
    """Measure the lifts of the ``typed`` axes' titles again: the fit of a later title can move
    an earlier panel's frame, and its letter with it. Left as it was where the new lifts would
    cost a frame more than a seventh of its height, or a frame is hardly taller than its letter
    (a page with no room to give)."""

    def heights() -> list[float]:
        return [float(ax.get_window_extent(rend).height) for ax in fig.axes]

    axes = [fig.axes[ai] for ai in typed]
    old = [float(getattr(ax.title, "_qz_lift", 0.0)) for ax in axes]
    had = heights()
    line = max(t.get_window_extent(rend).height for ax in axes for t in letters_of(ax))
    if min(had) < 2 * line:
        return
    new = [lift_clear(fig, rend, ax, letters_of(ax)) / fig.dpi for ax in axes]
    if all(abs(a - b) * fig.dpi <= 0.5 for a, b in zip(old, new, strict=True)):
        return
    fig.canvas.draw()
    if any(now < KEPT * was for now, was in zip(heights(), had, strict=True)):
        for ax, up in zip(axes, old, strict=True):
            lift_title(fig, ax, up)
        fig.canvas.draw()


def letters_of(ax: Any) -> list[Text]:
    """The panel letters of ``ax`` on the title's line."""
    return [t for t in title_artists(ax)[3:] if t.get_text().strip()]


def lift_title(fig: Figure, ax: Any, inches: float) -> None:
    """Set the plot title of ``ax`` ``inches`` above its usual place."""
    up = ScaledTranslation(0, inches, fig.dpi_scale_trans)
    ax.title.set_transform(ax.transAxes + ax.titleOffsetTrans + up)
    ax.title._qz_lift = inches


def lift_clear(fig: Figure, rend: Any, ax: Any, beside: Sequence[Text]) -> float:
    """Lift the title of ``ax`` over any of ``beside`` (panel letters on its line) it would
    touch; the pixels lifted."""
    if not beside:
        return 0.0
    lift_title(fig, ax, 0.0)
    box = ax.title.get_window_extent(rend)
    others = [t.get_window_extent(rend) for t in beside]
    tops = [
        o.y1 - box.y0 + 2.0
        for o in others
        if box.x0 < o.x1 + 2.0 and o.x0 < box.x1 + 2.0 and box.y0 < o.y1
    ]
    up = float(max(tops, default=0.0))
    lift_title(fig, ax, up / fig.dpi)
    return up


def _sizes(size0: float, least: float) -> list[float]:
    out = [size0]
    while out[-1] * STEP > least:
        out.append(out[-1] * STEP)
    if out[-1] > least:
        out.append(least)
    return out


def _balanced(line: str, room: float, measure: Measure) -> str:
    """``line`` in as few lines as ``room`` needs, of about one length."""
    out = wrap_title(line, room, measure)
    n = out.count("\n") + 1
    if n == 1:
        return out
    even = wrap_lines(line, n, measure(line) / n * 1.02, measure)
    return even if all(measure(p) <= room for p in even.split("\n")) else out


def _orphan(pieces: str) -> bool:
    """One typed line broken so that a single short word stands alone."""
    parts = pieces.split("\n")
    return len(parts) > 1 and any(" " not in p and len(p) <= SHORT for p in parts)


def _cut(line: str, room: float, measure: Measure) -> str:
    if "$" in line or measure(line) <= room:
        return line
    keep = len(line) - 1
    while keep > 1 and measure(cut_end(line, keep)) > room:
        keep -= 1
    return cut_end(line, keep)


def fit_typed(
    fig: Figure,
    rend: Any,
    lab: Text,
    rooms: Sequence[float],
    high: float,
    measure_at: Callable[[float], Measure],
    clean: Callable[[], bool],
    trial: Callable[[str, float], bool],
    drop_lines: bool = False,
    lift: Callable[[], float] = lambda: 0.0,
) -> bool:
    """Fit ``lab``; True when it was changed.

    ``rooms``: the widths a line may be broken to, the usual one first. ``high``: the most the
    title takes, its lift included. ``lift()`` moves the title off a panel letter and says by
    how many pixels. ``clean()`` says whether the title as it stands collides with nothing;
    ``trial(text, pt)`` draws it so (giving it room) and says the same. ``drop_lines``: a figure
    page, where the last lines may be left out."""
    text0, size0 = lab.get_text(), float(lab.get_fontsize())
    typed = str(getattr(lab, "_qz_typed", text0)).splitlines()
    wide = float(fig.bbox.width)

    up = 0.0

    def tall() -> float:
        return float(lab.get_window_extent(rend).height) + up

    def within(width: float = wide) -> bool:
        box = lab.get_window_extent(rend)
        return bool(box.width <= width + 0.5 and tall() <= high + 0.5)

    def show(text: str, size: float) -> None:
        nonlocal up
        lab.set_text(text)
        lab.set_fontsize(size)
        up = lift()

    if within() and clean():
        return False
    least = min(MIN_TYPED_PT, size0)
    whole = "\n".join(typed)
    for size in _sizes(size0, max(least, size0 * NEAR)):
        show(whole, size)
        if within() and trial(whole, size):
            return True
    orphaned: tuple[str, float] | None = None  # clean, but a short word stands alone
    fits: tuple[str, float] | None = None  # the largest that fits but touches something
    for room in rooms:
        for size in _sizes(size0, least):
            measure = measure_at(size)
            lines = [_balanced(line, room, measure) for line in typed]
            text = "\n".join(lines)
            show(text, size)
            if not within():
                continue
            if trial(text, size):
                if not any(_orphan(line) for line in lines):
                    return True
                orphaned = orphaned or (text, size)
            elif room == rooms[-1]:
                fits = fits or (text, size)
        if orphaned:
            break
    best = orphaned or fits
    if best is None:  # even the smallest is too wide or too tall: cut, or shrink the math
        room = rooms[-1]
        measure = measure_at(least)
        rows = [
            _cut(row, room, measure)
            for line in typed
            for row in _balanced(line, room, measure).split("\n")
        ]
        show("\n".join(rows), least)
        while drop_lines and len(rows) > 1 and tall() > high:
            rows.pop()
            last = rows[-1].rstrip(ELLIPSIS + " ,;:-(") + ELLIPSIS
            while len(last) > 2 and "$" not in last and measure(last) > room:
                last = last[:-2].rstrip(" ,;:-(") + ELLIPSIS
            show("\n".join(rows[:-1] + [last]), least)
        best = lab.get_text(), least
        if "$" in best[0]:
            for size in _sizes(least, min(MIN_MATH_PT, least)):
                show(best[0], size)
                best = best[0], size
                if within(room):
                    break
    show(*best)  # its own lift, not that of the size tried last
    trial(*best)
    return True


def fewer_lines(fig: Figure, lab: Text, clean_at: Callable[[str, float], bool]) -> None:
    """A page title that touches a neighbour at every size: small, and its last lines left out
    until it is clear. Left as it is where not even its first line is clear."""
    text0, size0 = lab.get_text(), float(lab.get_fontsize())
    size = min(MIN_TYPED_PT, size0)
    rows = text0.split("\n")
    if clean_at(text0, size):
        return
    while len(rows) > 1:
        rows.pop()
        last = rows[-1].rstrip(ELLIPSIS + " ,;:-(")
        if last and clean_at("\n".join(rows[:-1] + [last + ELLIPSIS]), size):
            return
    clean_at(text0, size0)


def size_typed_titles(fig: Figure) -> None:
    """Before the layout: make a typed title that is taller than its share of the page, or wider
    than the page, small enough (``tight_layout`` cannot solve for such a title). Any other is
    not touched, and nothing is drawn for it. The typed lines are kept on the artist, so the
    later fit breaks them again from the originals."""
    for ax in fig.axes:
        lab = ax.title
        if ax.name == "3d" or "\n" not in lab.get_text():
            continue
        rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
        high = panel_high(fig, ax)
        box = lab.get_window_extent(rend)
        if box.width <= fig.bbox.width and box.height <= high:
            continue
        lab._qz_typed = lab.get_text()  # type: ignore[attr-defined]

        def measure_at(size: float, lab: Text = lab, rend: Any = rend) -> Measure:
            lab.set_fontsize(size)
            props = lab.get_fontproperties()
            return lambda s: float(rend.get_text_width_height_descent(s, props, False)[0])

        def place(text: str, size: float, lab: Text = lab) -> bool:
            lab.set_text(text)
            lab.set_fontsize(size)
            return True

        room = fig.bbox.width * PLOT_SHARE
        fit_typed(fig, rend, lab, [room], high, measure_at, lambda: True, place)

"""Room for the page stars outside their brackets: the Y range grows, only as far as it must.

Origin writes a star just outside its bracket: over a top bracket, under a bottom one. At a small
export the plot area is short and the band under the lowest bracket (or over the highest) is
thinner than a star, so ``figure_star_place`` falls back to the INSIDE of the bracket, over boxes
and whiskers. This runs once after the layout, before the draw: it measures, in points, the room
each star needs outside its bracket (``star_place``'s gap, the star's own height, its pad) against
the frame, and widens the limit on that side by the shortfall. Nothing else moves; saved data is
untouched (a view limit of one export). A linear, non-inverted Y axis only. Pure layer.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_star_layout import INK_SHARE
from quantized.calc.figure_star_place import GAP_PT, PAD_PT, SIZE_EM

__all__ = ["fit_star_room", "grow_for_stars", "grow_height_for_nested"]

_PASSES = 6
_SPARE_PT = 1.0  # a little more than the least, so a rounding does not leave it a hair short


def _shortfall(ax: Any) -> tuple[float, float]:
    """(points short under the lowest bracket's stars, points short over the highest's)."""
    k = float(72.0 / ax.figure.dpi)
    floor = float(ax.transAxes.transform((0, 0))[1]) * k
    ceil = float(ax.transAxes.transform((0, 1))[1]) * k
    lines = [ln for ln in ax.lines if ln.get_gid() == "page-bracket" and ln.get_visible()]
    low = high = 0.0
    for text in ax.texts:
        if text.get_gid() != "page-star":
            continue
        x, v = text.xy
        owner = None
        for ln in lines:
            xs, ys = ln.get_xdata(), ln.get_ydata()
            if min(xs[0], xs[2]) <= x <= max(xs[0], xs[2]):
                bar = float(ax.transData.transform((x, float(ys[1])))[1]) * k
                at = float(ax.transData.transform((x, v))[1]) * k
                if owner is None or abs(bar - at) < abs(owner - at):
                    owner = bar
        if owner is None:
            continue
        size = SIZE_EM * float(text.get_fontsize())
        need = GAP_PT + size + PAD_PT
        if text.get_va() == "bottom":
            high = max(high, owner + need - ceil)
        else:
            low = max(low, floor - (owner - need))
    return low, high


def grow_for_stars(ax: Any) -> bool:
    """Widen ``ax``'s Y limits until every star fits outside its bracket; True when they moved."""
    if ax.get_yscale() != "linear" or ax.yaxis_inverted():
        return False
    moved = False
    for _ in range(_PASSES):
        low, high = _shortfall(ax)
        if low <= 0.0 and high <= 0.0:
            break
        lo, hi = ax.get_ylim()
        k = float(72.0 / ax.figure.dpi)
        edge = ax.transAxes.transform([(0, 0), (0, 1)])
        height = float(edge[1][1] - edge[0][1]) * k
        per_pt = (hi - lo) / height if height > 0 else 0.0
        if per_pt <= 0.0:
            break
        ax.set_ylim(lo - (low + _SPARE_PT if low > 0 else 0.0) * per_pt * 1.5,
                    hi + (high + _SPARE_PT if high > 0 else 0.0) * per_pt * 1.5)
        moved = True
    return moved


MAX_GROWTH = 3.0  # the plot area never grows past this many times its height


def _nested_growth(ax: Any) -> float:
    """How many times taller the plot area must be for every nested pair's stars to fit between
    their bars (1.0: they all fit). A star's own bar, and the nearest bar over it whose span also
    holds the star's x, are ``gap`` points apart in the drawing; the star needs its box, a gap on
    each side and its pad."""
    k = float(72.0 / ax.figure.dpi)
    lines = [ln for ln in ax.lines if ln.get_gid() == "page-bracket" and ln.get_visible()]
    grow = 1.0
    for text in ax.texts:
        if text.get_gid() != "page-star" or text.get_va() != "bottom":
            continue
        x, v = text.xy
        found = []  # (bar in points, span) of every bracket over the star's x
        for ln in lines:
            xs, ys = ln.get_xdata(), ln.get_ydata()
            lo, hi = min(xs[0], xs[2]), max(xs[0], xs[2])
            if lo <= x <= hi:
                bar = float(ax.transData.transform((x, float(ys[1])))[1]) * k
                found.append((bar, lo, hi))
        at = float(ax.transData.transform((x, v))[1]) * k
        if len(found) < 2:
            continue
        own_bar, o_lo, o_hi = min(found, key=lambda f: abs(f[0] - at))
        # nested: a bracket over this one whose span holds the whole of it (a staggered pair that
        # only overlaps is left to the layout)
        over = [b for b, lo, hi in found if b > own_bar + 0.5 and lo <= o_lo and hi >= o_hi]
        own = own_bar
        if not over or at >= min(over):
            continue  # nothing above it to fit under, or it is written over the outer bar already
        room = min(over) - own
        # what the layout's snug search (``figure_star_layout``) asks: the glyph's ink, half a gap
        # each side, a small pad; a little over, so a rounding does not leave it a hair short
        need = 1.1 * (INK_SHARE * SIZE_EM * float(text.get_fontsize()) + GAP_PT + 0.4 * PAD_PT)
        if room > 0 and need > room:
            grow = max(grow, need / room)
    return min(grow, MAX_GROWTH)


def grow_height_for_nested(fig: Any, ax: Any, relayout: Any) -> bool:
    """Make the figure taller, just enough, so nested brackets have room for their stars between
    their bars; ``relayout()`` runs the layout again at the new size. The axes' limits and the data
    are untouched. True when the figure grew."""
    grow = _nested_growth(ax)
    if grow <= 1.0:
        return False
    plot_in = float(ax.get_position().height) * float(fig.get_figheight())
    width, height = fig.get_size_inches()
    fig.set_size_inches(width, height + (grow - 1.0) * plot_in * 1.05)
    relayout()
    return True


def fit_star_room(fig: Any, ax: Any, relayout: Any) -> None:
    """After the layout: the figure taller for nested brackets, then the Y limits for the rest."""
    grow_height_for_nested(fig, ax, relayout)
    grow_for_stars(ax)

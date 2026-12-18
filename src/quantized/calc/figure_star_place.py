"""A page's significance star stays clear of the bracket line it belongs to, and inside the frame.

The canvas twin is ``components/Stage/statStarPlace.ts``; both read
``tests/fixtures/wire/star_place.json``. Origin writes a star's place against ITS font: in ours the
text box can reach the bracket's bar. The rule, in one length unit with y UP: a star whose box
(``size`` tall; ``bc`` stands on its y, ``tc`` hangs from it) comes within ``gap`` of a bar of a
bracket it stands in is moved clear of it. A ``bc`` star stands ``gap`` over the bar, or, when that
would cross ``ceil`` (the frame's top edge), hangs ``gap`` under it, inside the bracket. A ``tc``
star hangs ``gap`` under the bar, or, when that would cross ``floor`` (the frame's bottom edge),
stands over it (inside the bracket when the bracket opens upward). Nothing else moves. Pure layer.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_star_layout import layout_stars, star_width
from quantized.calc.figure_star_obstacles import axes_obstacles
from quantized.heavy_import import heavy_imports

__all__ = ["CAP_HALF_SLOT", "GAP_PT", "SIZE_EM", "install_star_placer", "star_nudge", "star_place"]

GAP_PT = 3.0
PAD_PT = 1.5  # the room a star keeps from any line, box or other star
SIZE_EM = 1.15  # the star's box, in font sizes
CAP_HALF_SLOT = 0.125  # matplotlib's default cap: half of a half-slot box (the screen's is 0.15)


def star_place(
    anchor: str,
    y: float,
    bars: Sequence[float],
    size: float,
    gap: float,
    floor: float,
    ceil: float = float("inf"),
) -> tuple[str, float]:
    """``(anchor, y)`` of the star after the rule above (lengths y UP)."""
    lo, hi = (y, y + size) if anchor == "bc" else (y - size, y)
    hit = [b for b in bars if lo - gap <= b <= hi + gap]
    if not hit:
        return anchor, y
    over, under = max(hit) + gap, min(hit) - gap
    if anchor == "bc":
        return ("bc", over) if over + size <= ceil else ("tc", under)
    if under - size >= floor:
        return "tc", under
    return ("bc", over) if over + size <= ceil else ("tc", under)


def star_nudge(
    cx: float,
    anchor: str,
    y: float,
    size: float,
    width: float,
    arms: Sequence[tuple[float, float, float]],
    cap_half: float,
    gap: float,
) -> float:
    """The centre a star takes so its box clears the whisker caps under the arms of its bracket.

    ``arms`` are ``(x, y, bar)``: an arm's free end and the level of its bar (x right, y UP). An arm
    whose end the box reaches (within ``gap``, on the side the arm points to) keeps the box ``gap``
    clear of its cap (``cap_half`` each side of the arm); the star moves toward the inside of the
    bracket only as far as it must, midway between two arms when there is no room. The mirror of
    ``starNudge``."""
    bottom, top = (y, y + size) if anchor == "bc" else (y - size, y)
    lo, hi = float("-inf"), float("inf")
    for ax_, ay, _bar in arms:
        if not (bottom <= ay + gap and top >= ay - gap):  # the box reaches the level of the cap
            continue
        if ax_ <= cx:
            lo = max(lo, ax_ + cap_half + gap + width / 2)
        else:
            hi = min(hi, ax_ - cap_half - gap - width / 2)
    if lo > hi:
        return (lo + hi) / 2
    return min(max(cx, lo), hi)


_VA = {"tc": "top", "bc": "bottom"}


def install_star_placer(ax: Any) -> None:
    """Place the page stars of ``ax`` at draw time, with the axes as they then stand."""
    with heavy_imports("matplotlib.artist"):
        from matplotlib.artist import Artist

    class _Placer(Artist):
        def __init__(self) -> None:
            super().__init__()
            self.set_in_layout(False)
            self.set_zorder(5.9)
            self.set_clip_on(False)

        def draw(self, renderer: Any) -> None:
            k = float(72.0 / ax.figure.dpi)
            floor = float(ax.transAxes.transform((0, 0))[1]) * k
            ceil = float(ax.transAxes.transform((0, 1))[1]) * k

            def up(x: float, v: float) -> float:
                return float(ax.transData.transform((x, v))[1]) * k

            def across(x: float) -> float:
                return float(ax.transData.transform((x, 0.0))[0]) * k

            lines = [ln for ln in ax.lines if ln.get_gid() == "page-bracket" and ln.get_visible()]
            slot_pt = abs(across(1.0) - across(0.0))
            recs = []
            for text in ax.texts:
                if text.get_gid() != "page-star":
                    continue
                if not hasattr(text, "_qz_star"):
                    anchor0 = "bc" if text.get_va() == "bottom" else "tc"
                    text._qz_star = (text.xy[0], text.xy[1], anchor0)
                x, v, anchor = text._qz_star
                bars = []
                arms = []
                owner = None  # the bracket over the star's x whose bar is nearest its y
                for ln in lines:
                    xs, ys = ln.get_xdata(), ln.get_ydata()
                    if min(xs[0], xs[2]) <= x <= max(xs[0], xs[2]):
                        bar = up(x, float(ys[1]))
                        bars.append(bar)
                        arms += [
                            (across(float(xs[0])), up(x, float(ys[0])), bar),
                            (across(float(xs[3])), up(x, float(ys[3])), bar),
                        ]
                        if owner is None or abs(bar - up(x, v)) < abs(owner[2] - up(x, v)):
                            owner = (across(float(min(xs[0], xs[2]))),
                                     across(float(max(xs[0], xs[2]))), bar)
                font = float(text.get_fontsize())
                size = SIZE_EM * font
                a, y = star_place(anchor, up(x, v), bars, size, GAP_PT, floor, ceil)
                width = star_width(text.get_text(), font)
                cx = star_nudge(across(x), a, y, size, width, arms, CAP_HALF_SLOT * slot_pt, GAP_PT)
                recs.append((text, x, v, anchor, a, y, cx, size, width, owner))
            recs.sort(key=lambda r: r[6])
            left = float(ax.transAxes.transform((0, 0))[0]) * k
            right = float(ax.transAxes.transform((1, 0))[0]) * k
            obstacles = axes_obstacles(ax, k)
            laid = layout_stars(
                [
                    {"cx": r[6], "y": up(r[1], r[2]), "anchor": r[3], "w": r[8], "h": r[7],
                     "x1": r[9][0] if r[9] else 0.0, "x2": r[9][1] if r[9] else 0.0,
                     "bar": r[9][2] if r[9] else None}
                    for r in recs
                ],
                obstacles, (left, floor, right, ceil), GAP_PT, PAD_PT,
            )
            for (text, x, v, anchor, a, y, cx, _s, _w, _o), got in zip(recs, laid, strict=True):
                if got is not None:
                    cx, a, y = got
                lo_x, hi_x = left + _w / 2 + PAD_PT, right - _w / 2 - PAD_PT
                if lo_x <= hi_x:
                    cx = min(max(cx, lo_x), hi_x)  # the box stays inside the frame, off its ticks
                nx = x
                if cx != across(x):
                    nx = float(ax.transData.inverted().transform((cx / k, 0.0))[0])
                if (a, y) != (anchor, up(x, v)):
                    inv = ax.transData.inverted()
                    nv = float(inv.transform((float(ax.transData.transform((x, v))[0]), y / k))[1])
                    text.xyann = (nx, nv)
                    text.set_va(_VA[a])
                else:
                    text.xyann = (nx, v)
                    text.set_va(_VA[anchor])

    ax.add_artist(_Placer())

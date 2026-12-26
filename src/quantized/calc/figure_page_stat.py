"""A statistics panel's category labels on an Origin page: fitted, never cut (F-565).

An Origin page leaves its own room under a panel's frame, for its own (narrower, smaller) labels.
The category names of a statistics panel ("Hyperspectral optical sensors") are longer than that
room at our size, and the page edge cut them. They are broken at their word breaks to the slot's
width first (``figure_label_fit.wrap_to_width``, at most ``_PAGE_LINES`` lines, never over another
panel), drawn smaller (down to the last of ``_PAGE_SCALES``) when a word is wider than the slot or
the lines need more room, else drawn smaller on one line down to ``MIN_SCALE`` of their size, and
only names still too long are cut with an ellipsis, none dropped. The generic tick thinning of
``figure_page_polish`` is not applied to a statistics axis (it blanks a name that touches its
neighbour; the category axis has its own rule). A panel that already fits is not touched.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from matplotlib.font_manager import FontProperties
from matplotlib.transforms import Bbox

from quantized.calc.figure_label_fit import LABEL_SCALES, wrap_to_width
from quantized.calc.figure_page_bands import ellipsize
from quantized.calc.figure_page_scale import ORIGIN_SIZED_ATTR
from quantized.calc.figure_reduction import LEAST_LEGEND_PT, least_share

__all__ = ["MIN_SCALE", "STAT_ATTR", "fit_stat_labels", "mark_stat_axes", "scale_glyphs"]

STAT_ATTR = "_qz_stat_panel"
MIN_SCALE = 0.6
_PAD_PT = 2.0
_STEP = 0.05
_MIN_CHARS = 4  # the shortest a name is cut to
_PAGE_SCALES = (*LABEL_SCALES, 0.7, 0.65, 0.6, 0.55, 0.5)  # a page tick font is large
_PAGE_LINES = 5  # Origin breaks a page's names over four and five lines (soil deep Graph10)
_SLOT_FILL = 0.94  # a wrapped line fills this much of its slot: neighbours never touch


def mark_stat_axes(ax: Any) -> None:
    """Tag ``ax`` as a statistics panel's axes (read by ``fit_stat_labels`` and the page polish)."""
    setattr(ax, STAT_ATTR, True)


def is_stat_axes(ax: Any) -> bool:
    return bool(getattr(ax, STAT_ATTR, False))


def _labels(ax: Any) -> list[Any]:
    return [t for t in ax.get_xticklabels() if t.get_visible() and t.get_text()]


def _inside(fig: Any, renderer: Any, labels: Iterable[Any]) -> bool:
    page = Bbox.from_bounds(0, 0, *fig.bbox.size)
    pad = _PAD_PT * fig.dpi / 72.0
    for t in labels:
        b = t.get_window_extent(renderer)
        if b.x0 < page.x0 + pad or b.x1 > page.x1 - pad or b.y0 < page.y0 + pad:
            return False
    return True


def _apart(renderer: Any, labels: Iterable[Any]) -> bool:
    """No two neighbouring labels overlap (an upright axis: names are cut, never printed over)."""
    boxes = sorted((t.get_window_extent(renderer) for t in labels), key=lambda b: b.x0)
    return all(a.x1 <= b.x0 for a, b in zip(boxes, boxes[1:], strict=False))


def _fits(fig: Any, renderer: Any, ax: Any) -> bool:
    kept = _labels(ax)
    return _inside(fig, renderer, kept) and _apart(renderer, kept)


def _clear_of_panels(fig: Any, renderer: Any, ax: Any) -> bool:
    """No label of ``ax`` stands over another panel (a name of many lines above a lower row)."""
    own = ax.get_window_extent(renderer)
    others = [a.get_window_extent(renderer) for a in fig.axes if a is not ax and a.get_visible()]
    below = [o for o in others if not o.fully_overlaps(own)]  # a twin or an inset shares the panel
    boxes = [t.get_window_extent(renderer) for t in _labels(ax)]
    return not any(b.fully_overlaps(o) for b in boxes for o in below)


def _slot_pitch_px(ax: Any, renderer: Any) -> float:
    """One category slot's width in pixels: the axes width over the tick spacing."""
    ticks = sorted(float(t) for t in ax.get_xticks())
    gaps = [b - a for a, b in zip(ticks, ticks[1:], strict=False) if b - a > 1e-9]
    lo, hi = sorted(ax.get_xlim())
    step = min(gaps) if gaps else (hi - lo)
    return float(ax.get_window_extent(renderer).width * step / max(hi - lo, 1e-9))


def _wrapped(fig: Any, renderer: Any, ax: Any, every: list[str], base: list[float]) -> bool:
    """Break the names at their word breaks to the slot's width, at the largest size of
    ``LABEL_SCALES`` at which every name does and the whole fits the page. True when it does."""
    pitch = _slot_pitch_px(ax, renderer)
    ax.tick_params(axis="x", labelrotation=0)  # broken names stand upright, centred on their tick
    for t in ax.get_xticklabels():
        t.set_ha("center")
    plain = [t.replace("\n", " ") for t in every]
    size = max(base) if base else 10.0
    # a small name that is whole beats a larger one cut short, as in a legend
    least = least_share(fig, size, _PAGE_SCALES[-1], LEAST_LEGEND_PT)
    for scale in (s for s in _PAGE_SCALES if s >= least):
        prop = FontProperties(size=size * scale)

        def width(text: str, prop: FontProperties = prop) -> float:
            return float(renderer.get_text_width_height_descent(text, prop, False)[0])

        slot = pitch * _SLOT_FILL
        lines = [wrap_to_width(t, width, slot, _PAGE_LINES) if t else [""] for t in plain]
        if any(ln is None for ln in lines):
            continue
        tall = max(len(ln) for ln in lines if ln is not None) * size * scale * fig.dpi / 72.0
        if tall > ax.get_window_extent(renderer).y0:  # more lines than the page has room for
            continue
        ax.set_xticklabels(["\n".join(ln) for ln in lines if ln is not None])
        for t, b in zip(ax.get_xticklabels(), base, strict=False):
            t.set_fontsize(b * scale)
        fig.canvas.draw()
        if _fits(fig, renderer, ax) and _clear_of_panels(fig, renderer, ax):
            return True
    ax.set_xticklabels(plain)  # no wrap fits: back to one line for the shrink and shorten steps
    for t, b in zip(ax.get_xticklabels(), base, strict=False):
        t.set_fontsize(b)
    return False


def fit_stat_labels(fig: Any) -> None:
    """Fit the x tick labels of every statistics axes of ``fig`` inside the page."""
    axes = [a for a in fig.axes if is_stat_axes(a)]
    if not axes:
        return
    fig.canvas.draw()
    renderer = fig._get_renderer()  # the figure's own (Agg) renderer, as figure_category_axis
    for ax in axes:
        labels = _labels(ax)
        if not labels or _inside(fig, renderer, labels):
            continue
        base = [t.get_fontsize() for t in labels]
        every_base = [t.get_fontsize() for t in ax.get_xticklabels()]
        if _wrapped(fig, renderer, ax, [t.get_text() for t in ax.get_xticklabels()], every_base):
            continue
        labels = _labels(ax)
        scale = 1.0
        least = least_share(fig, max(base), MIN_SCALE)
        while scale > least + 1e-9 and not _inside(fig, renderer, labels):
            scale = max(least, scale - _STEP)
            for t, size in zip(labels, base, strict=True):
                t.set_fontsize(size * scale)
        if not _inside(fig, renderer, labels):  # still cut: upright, names shortened to their slot
            ax.tick_params(axis="x", labelrotation=0)
            for t in ax.get_xticklabels():
                t.set_ha("center")
        every = [t.get_text() for t in ax.get_xticklabels()]  # kept in place: a blank stays blank
        fig.canvas.draw()
        if not _fits(fig, renderer, ax):
            _shorten(fig, renderer, ax, every)


def _shorten(fig: Any, renderer: Any, ax: Any, every: list[str]) -> None:
    """The names of ``every`` cut to the longest common length that fits. Each try redraws the
    figure, so the length is searched by halves (a 200-character name: 8 tries, not 196)."""

    def show(chars: int) -> None:
        ax.set_xticklabels([ellipsize(text, chars) for text in every])  # the formatter owns it
        fig.canvas.draw()

    fits, cut = _MIN_CHARS, max(len(text) for text in every)
    while cut - fits > 1:
        mid = (fits + cut) // 2
        show(mid)
        if _fits(fig, renderer, ax):
            fits = mid
        else:
            cut = mid
    show(fits)


def scale_glyphs(ax: Any, fig_width_in: float, ref_width_in: float) -> float:
    """Shrink the glyphs of a statistics panel (outline widths, summary markers, whiskers) with the
    panel's width: they are drawn in points for a ``ref_width_in`` figure, and on a small page of
    several panels they would stand out of their frame (soil deep Graph4: 3 in, two panels).
    Never enlarges. Returns the factor used."""
    width = float(ax.get_position().width) * fig_width_in
    k = min(1.0, width / (0.8 * ref_width_in))
    if k >= 1.0:
        return 1.0
    for line in ax.get_lines():
        if getattr(line, ORIGIN_SIZED_ATTR, False):
            continue  # Origin's size, already times the page scale (F-887)
        line.set_linewidth(line.get_linewidth() * k)
        line.set_markersize(line.get_markersize() * k)
        line.set_markeredgewidth(line.get_markeredgewidth() * k)
    for coll in ax.collections:
        coll.set_linewidth([w * k for w in coll.get_linewidth()])
    for patch in ax.patches:
        if getattr(patch, ORIGIN_SIZED_ATTR, False):
            continue
        patch.set_linewidth(patch.get_linewidth() * k)
    return k

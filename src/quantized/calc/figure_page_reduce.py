"""What a page that is laid out wider and drawn smaller (``figure_page_plan``) changes on its
figure as first built, before anything is made to fit (:func:`prepare_reduced`), and after the
titles were fitted one by one (:func:`even_titles`).

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Collection
from typing import Any

from quantized.calc.figure_reduction import LEAST_PT, reduction

__all__ = ["even_titles", "prepare_reduced", "two_lines"]

_MOST_SHARE = 0.75  # a break that leaves a longer line than this gains too little
_MOST_APART = 1.25  # of two axis titles of one page, the one shrunk least over the one shrunk most


def two_lines(text: str) -> str:
    """``text`` on two lines, broken at the blank nearest its middle (a bracket that starts there
    first); unchanged where no such break shortens it enough. Never inside ``$..$`` markup."""
    text = " ".join(text.split())
    n = len(text)
    at = [i for i, c in enumerate(text) if c == " " and text[:i].count("$") % 2 == 0]
    if not at:
        return text
    best = min(at, key=lambda i: max(i, n - i - 1) - (0.15 * n if text[i + 1] in "([" else 0.0))
    if max(best, n - best - 1) > _MOST_SHARE * n:
        return text
    return f"{text[:best]}\n{text[best + 1 :]}"


def prepare_reduced(fig: Any, reduce: float, wrap: Collection[tuple[int, str]] = ()) -> None:
    """``fig``, a page just built, will be written smaller by ``reduce``. Every number, note, title
    and legend whose size would fall under ``LEAST_PT`` is drawn larger, up to that size but never
    over the size it has on the page at full size. The titles in ``wrap`` (panel, "x" or "y") take
    two lines, and a title of blanks, which prints nothing, stops asking for room."""
    held: Any = getattr(fig, "qz_page_axes", None) or ([], [])
    texts = [t for ax in fig.axes for t in ax.texts] + list(fig.texts)
    for ax in fig.axes:
        for label in (ax.xaxis.label, ax.yaxis.label):
            if str(label.get_text()).strip():
                texts.append(label)
            else:
                label.set_text("")
        legend = ax.get_legend()
        if legend is not None:
            texts += [*legend.get_texts(), legend.get_title()]
    for i, which in wrap:
        label = getattr(held[0][i], f"{which}axis").label
        label.set_text(two_lines(str(label.get_text())))
        label.set_multialignment("center")
    fig.qz_full_pt = []  # the size of each axis' numbers at full size (figure_page_text_fit)
    for ax in fig.axes:
        for axis in (ax.xaxis, ax.yaxis):
            ticks = axis.get_major_ticks()
            size = float(ticks[0].label1.get_fontsize()) if ticks else LEAST_PT / reduce
            fig.qz_full_pt.append((axis, size))
            if size * reduce < LEAST_PT:
                axis.set_tick_params(labelsize=min(size, LEAST_PT) / reduce)
    for t in texts:
        size = float(t.get_fontsize())
        if size * reduce < LEAST_PT:
            t.set_fontsize(min(size, LEAST_PT) / reduce)
    insets = held[1] or [False] * len(held[0])
    own = [ax for ax, inset in zip(held[0], insets, strict=True) if not inset]
    twins = [ax for ax in fig.axes if ax not in held[0]]
    labels = [axis.label for ax in (*own, *twins) for axis in (ax.xaxis, ax.yaxis)]
    fig.qz_title_pt = [(label, float(label.get_fontsize())) for label in labels]


def even_titles(fig: Any) -> None:
    """On a page drawn smaller: no axis title much larger than another one that had to shrink
    ("RMSE" at 7 pt beside "R2" at 13). The larger ones follow it, never under ``LEAST_PT``."""
    held = [
        (label, size)
        for label, size in getattr(fig, "qz_title_pt", ())
        if size > 0 and label.get_visible() and str(label.get_text()).strip()
    ]
    if len(held) < 2 or reduction(fig) >= 1.0:
        return
    most = _MOST_APART * min(float(label.get_fontsize()) / size for label, size in held)
    least = LEAST_PT / reduction(fig)
    for label, size in held:
        now = float(label.get_fontsize())
        label.set_fontsize(min(now, max(size * most, least)))

"""Numbers on contour lines that do not stand on each other.

``label_contours`` is ``ax.clabel`` that remembers what it was given and the lines as they were
before the labels cut gaps into them. ``thin_contour_labels`` runs on the probe copy of a figure
(``figure_probe``, after the layout, where the labels stand where they will be drawn): the labels
are taken longest line first, and one that would come within 1 em of one already kept is dropped.
When any is dropped, the figure is given an operation (``fig._qz_ops``) that puts the lines back
and labels them again at the kept places only. Labels that keep clear of each other are not
touched, so such a figure's bytes do not change. Pure layer.
"""

from __future__ import annotations

import copy
from collections.abc import Callable
from typing import Any

import numpy as np
from matplotlib.figure import Figure

__all__ = ["label_contours", "thin_contour_labels"]

_KW = "_qz_clabel"
_PATHS = "_qz_paths0"


def label_contours(ax: Any, cs: Any, **kw: Any) -> Any:
    """``ax.clabel(cs, **kw)``, keeping ``kw`` and the unlabelled lines for the export's fit."""
    setattr(cs, _PATHS, [copy.deepcopy(p) for p in cs.get_paths()])
    setattr(cs, _KW, dict(kw))
    return ax.clabel(cs, **kw)


def _length(path: Any, transform: Any) -> float:
    pts = np.asarray(transform.transform(path.vertices))
    if len(pts) < 2:
        return 0.0
    step = np.hypot(*np.diff(pts, axis=0).T)
    return float(np.nansum(step))


def _level_index(cs: Any, i: int) -> int:
    v = cs.labelCValues[i] if i < len(cs.labelCValues) else None
    idx = list(getattr(cs, "labelIndiceList", []))
    if v is None or not idx:
        return 0
    if getattr(cs, "labelMappable", cs) is cs:
        return int(np.argmin(np.abs(np.asarray(cs.cvalues, dtype=float) - float(v))))
    return int(idx[min(int(v), len(idx) - 1)])


def _kept(cs: Any, rend: Any, dpi: float) -> list[int]:
    paths = getattr(cs, _PATHS)
    tr = cs.axes.transData
    texts = list(cs.labelTexts)
    order = sorted(
        range(len(texts)),
        key=lambda i: -_length(paths[min(_level_index(cs, i), len(paths) - 1)], tr),
    )
    kept: list[int] = []
    boxes: list[tuple[float, float, float, float]] = []
    for i in order:
        t = texts[i]
        bb = t.get_window_extent(rend)
        em = float(t.get_fontsize()) * dpi / 72.0
        pad = 0.65 * em  # more than half an em: the labels move a little when they are re-placed
        box = (bb.x0 - pad, bb.y0 - pad, bb.x1 + pad, bb.y1 + pad)
        if any(
            min(box[2], o[2]) > max(box[0], o[0]) and min(box[3], o[3]) > max(box[1], o[1])
            for o in boxes
        ):
            continue
        kept.append(i)
        boxes.append(box)
    return sorted(kept)


def _relabel_op(ai: int, ci: int, spots: list[tuple[float, float]]) -> Callable[[Figure], None]:
    def op(fig: Figure) -> None:
        cs: Any = fig.axes[ai].collections[ci]
        for t in list(cs.labelTexts):
            try:
                t.remove()
            except ValueError:  # a copied figure's artist no longer knows its list
                t.set_visible(False)
        cs.labelTexts = []
        cs.labelCValues = []
        cs.set_paths([copy.deepcopy(p) for p in getattr(cs, _PATHS)])
        cs.clabel(**{**getattr(cs, _KW), "manual": spots})

    return op


def thin_contour_labels(fig: Figure) -> int:
    """Thin the contour labels of the probe ``fig`` (already drawn); returns how many axes."""
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    ops: list[Callable[[Figure], None]] = fig.__dict__.setdefault("_qz_ops", [])
    changed = 0
    for ai, ax in enumerate(fig.axes):
        for ci, cs_ in enumerate(ax.collections):
            cs: Any = cs_
            if not hasattr(cs, _KW) or not getattr(cs, "labelTexts", None):
                continue
            kept = _kept(cs, rend, float(fig.dpi))
            if len(kept) == len(cs.labelTexts):
                continue
            spots = [tuple(map(float, cs.labelTexts[i].get_position())) for i in kept]
            op = _relabel_op(ai, ci, spots)  # type: ignore[arg-type]
            op(fig)
            ops.append(op)
            changed += 1
    return changed

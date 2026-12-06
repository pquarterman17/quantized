"""Origin page labels of a spatial page, drawn on the exported figure (F-368).

A label Origin pins to the page ("(a)" above and left of a panel) arrives as ``{text, u, v}``: its
top-left corner as fractions of its OWN panel's frame (``u`` from the frame's left edge, ``v`` down
from its top edge; negative above / left of it). The frame is the panel's plot area, so the corner
is at ``frame.left + u * frame.width`` whatever the frame's size: the label stays beside its panel
at any export size, as on the screen (``frontend/src/lib/panelLayout.ts``).

``page_label_xy`` is the ONE position function. The screen's is the same arithmetic on pixels; both
are pinned by ``tests/fixtures/wire/page_labels.json``, asserted by
``tests/test_figure_page_labels.py`` and ``frontend/src/lib/panelLayout.pageLabels.test.ts``.
The text is drawn on the figure, not on the axes, so it is never clipped and a label outside the
plot area stays visible.

Pure layer: mapping in, matplotlib text out.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_labels import safe_mathtext_label

__all__ = ["clear_page_label", "draw_page_labels", "page_label_xy"]

_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def page_label_xy(rect: Sequence[float], u: float, v: float) -> tuple[float, float]:
    """The label corner ``(x, y)`` in the units and orientation of ``rect`` ``(left, top, width,
    height)``: ``rect`` is the frame, ``u`` / ``v`` the corner as fractions of it (``v`` down)."""
    left, top, width, height = rect
    return left + u * width, top + v * height


def clear_page_label(
    rect: Sequence[float],
    x: float,
    y: float,
    w: float,
    h: float,
    band: float,
    gap: float,
) -> tuple[float, float]:
    """The corner ``(x, y)`` of a ``w`` by ``h`` label moved clear of the frame ``rect``: a label
    that straddles the frame's left edge or its top edge, or sits over the ``band``-wide column of
    tick numbers left of the frame, stands ``gap`` above the frame's top edge instead, at the same
    x. A label wholly inside the frame, wholly outside it, or clear of the frame and its tick
    numbers stays. The screen's twin is ``clearPageLabel``
    (``frontend/src/lib/panelLayout.ts``), pinned by the ``clear`` cases of
    ``tests/fixtures/wire/page_labels.json``."""
    left, top, width, height = rect
    in_y = y + h > top and y < top + height
    on_left = x < left and x + w > left - band and in_y
    on_top = y < top < y + h and x + w > left and x < left + width
    return (x, top - gap - h) if on_left or on_top else (x, y)


def draw_page_labels(
    fig: Any,
    ax: Any,
    rect: Sequence[float],
    labels: Sequence[Mapping[str, Any]] | None,
    f: float | None = None,
) -> None:
    """Draw each label of one panel (``rect`` its page-normalised frame, top-left origin). On an
    Origin page (``f`` the page scale, ``calc.figure_page_scale``) a label that states its size
    ``pt`` in points of Origin's page is drawn at ``pt * f`` and in its own ``color``."""
    base = float(ax.xaxis.label.get_fontsize())
    fig_w, fig_h = (float(v) for v in fig.get_size_inches())
    renderer = fig.canvas.get_renderer()
    for label in labels or ():
        pt = label.get("pt")
        size = float(pt) * f if f is not None and isinstance(pt, (int, float)) and pt > 0 else base
        colour = label.get("color")
        u, v = float(label["u"]), float(label["v"])
        text = str(label.get("text", ""))
        if not (math.isfinite(u) and math.isfinite(v)) or not text.strip():
            continue
        x, y = page_label_xy(rect, u, v)
        t = fig.text(
            x,
            1.0 - y,  # matplotlib's figure y grows upward
            safe_mathtext_label(text),
            ha="left",
            va="top",
            fontsize=size,
            **({"color": colour} if isinstance(colour, str) and _HEX.fullmatch(colour) else {}),
            gid="page_label",
        )
        t.own_colour = isinstance(colour, str) and bool(_HEX.fullmatch(colour))
        # a label on its frame's edge or over its tick numbers stands over the frame (as on the
        # screen); the band is 2.5 font sizes, the gap a quarter of one, in page fractions
        box = t.get_window_extent(renderer)
        w, h = box.width / fig.dpi / fig_w, box.height / fig.dpi / fig_h
        em_x, em_y = size / 72.0 / fig_w, size / 72.0 / fig_h
        x, y = clear_page_label(rect, x, y, w, h, 2.5 * em_x, 0.25 * em_y)
        t.set_position((x, 1.0 - y))

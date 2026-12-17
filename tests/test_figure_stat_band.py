"""``calc.figure_stat_band``: the header band over a statistics frame (F-1480). Synthetic axes."""

from __future__ import annotations

from typing import Any

import matplotlib
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_group_notes import annotate_top_counts  # noqa: E402
from quantized.calc.figure_stat_axes import apply_stat_axes  # noqa: E402

BAND: dict[str, Any] = {
    "cells": [
        {"text": "6 to 10", "x0": 0.0, "x1": 0.5},
        {"text": "11-16", "x0": 0.5, "x1": 1.0},
    ],
    "fill": "#C5DBED",
    "em": 1.53,
}


def _fig(band: Any = BAND) -> Any:
    fig, ax = plt.subplots(figsize=(5, 3))
    ax.bar([1, 2, 3, 4], [1, 2, 1, 2])
    ax.set_xlim(0.5, 4.5)
    apply_stat_axes(fig, {"band": band})
    return fig, ax


def test_the_band_stands_over_the_frame_at_one_and_a_half_em() -> None:
    fig, ax = _fig()
    fig.canvas.draw()
    band = next(a for a in ax.artists if hasattr(a, "_cells"))
    box = band.get_window_extent()
    frame = ax.get_window_extent()
    assert box.y0 == pytest.approx(frame.y1) and box.x0 == pytest.approx(frame.x0)
    pt = ax.yaxis.get_major_ticks()[0].label1.get_fontsize()
    assert box.height == pytest.approx(1.53 * pt * fig.dpi / 72)
    import numpy as np
    image = np.asarray(fig.canvas.buffer_rgba())
    x, y = int(box.x0 + 10), int(fig.bbox.height - (box.y0 + box.height / 2)) + 4
    assert tuple(image[y, x][:3]) == (0xC5, 0xDB, 0xED)  # the fill, away from the text


def test_the_tight_extent_counts_the_band() -> None:
    fig, ax = _fig()
    fig.canvas.draw()
    tight = ax.get_tightbbox(fig.canvas.get_renderer())
    assert tight.y1 >= ax.get_window_extent().y1 + 10


@pytest.mark.parametrize(
    "bad",
    [None, {}, {"cells": [], "fill": "#C5DBED", "em": 1.5},
     {"cells": [{"text": "a", "x0": 0.6, "x1": 0.4}], "fill": "#C5DBED", "em": 1.5},
     {"cells": [{"text": 1, "x0": 0.0, "x1": 1.0}], "fill": "#C5DBED", "em": 1.5},
     {"cells": BAND["cells"], "fill": 3, "em": 1.5},
     {"cells": BAND["cells"], "fill": "#C5DBED", "em": 40}],
)
def test_a_malformed_band_draws_nothing(bad: Any) -> None:
    _f, ax = _fig(bad)
    assert not [a for a in ax.artists if hasattr(a, "_cells")]


def test_the_top_counts_and_the_title_stand_over_the_band() -> None:
    fig, ax = plt.subplots()
    ax.bar([1, 2], [1, 2])
    ax.set_title("T")
    annotate_top_counts(ax, [1, 2], [3, 4])
    before = ax.child_axes[0].xaxis.get_major_ticks()[0]._pad
    apply_stat_axes(fig, {"band": BAND})
    assert ax.child_axes[0].xaxis.get_major_ticks()[0]._pad > before + 10
    assert ax.title.get_text() == "T"

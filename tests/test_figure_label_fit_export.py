"""The export keeps plain point labels inside the plot and off neighbouring stems (S18 A-6).

A stick spectrum's third strongest line stood at the right edge and its label was cut off by the
plot area; "240" was printed across the stem of 241. Drawn here through the real renderer.
"""

from __future__ import annotations

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_point_labels import apply_point_labels  # noqa: E402


def _spectrum(labelled: list[int], stems: bool = True):
    fig, ax = plt.subplots(figsize=(6.4, 4.8))
    x = np.arange(1.0, 41.0)  # 40 lines, 1 unit apart: about 12 px per unit
    y = np.full(40, 100.0)
    y[[9, 10, 39]] = [900.0, 1000.0, 800.0]
    (line,) = ax.plot(x, y, "o", ms=3)
    ax.set_xlim(0, 41)
    ax.set_ylim(0, 1200)
    pts = [
        {"x": float(x[i]), "y": float(y[i]), "text": f"m/z {int(x[i])}", "s": 0} for i in labelled
    ]
    ov = {"point_labels": {"points": pts, **({"stems": [0]} if stems else {})}}
    apply_point_labels(ax, ov, [line], None)
    fig.canvas.draw()
    return fig, ax


def _extent(ax, ann):
    r = ax.figure.canvas.get_renderer()
    return ann.get_window_extent(r)


def test_a_label_at_the_right_edge_turns_to_the_left_of_its_point() -> None:
    fig, ax = _spectrum([39])
    (ann,) = ax.texts
    box = ax.get_window_extent()
    assert ann.get_visible()
    assert _extent(ax, ann).x1 <= box.x1 + 0.5
    assert ann.xyann[0] < 0  # left of the point
    plt.close(fig)


def test_a_label_does_not_cross_the_stem_of_its_neighbour() -> None:
    fig, ax = _spectrum([9])  # the 1000-high stem of x=11 stands two units to the right of x=10
    (ann,) = ax.texts
    ext = _extent(ax, ann)
    tall = ax.transData.transform((11.0, 1000.0))[0]
    assert ann.get_visible()
    assert not ext.x0 < tall < ext.x1  # the label sits to the left of its point instead
    assert ann.xyann[0] < 0
    plt.close(fig)


def test_without_stems_only_the_edge_matters() -> None:
    fig, ax = _spectrum([9], stems=False)
    (ann,) = ax.texts
    assert ann.get_visible() and abs(ann.xyann[0] - 3.0) < 1e-9  # the default slot, as always
    plt.close(fig)

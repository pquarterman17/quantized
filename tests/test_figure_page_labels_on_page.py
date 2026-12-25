"""A page label that the export's narrower margin would push off the page is drawn on it."""

from __future__ import annotations

import pytest

matplotlib = pytest.importorskip("matplotlib")
matplotlib.use("Agg")

from matplotlib import pyplot as plt  # noqa: E402

from quantized.calc.figure_page_labels import clear_labels_of_titles, draw_page_labels  # noqa: E402


@pytest.mark.parametrize(("u", "v"), [(-0.4, 0.1), (0.1, -0.4), (1.3, 0.5), (0.5, 1.3)])
def test_a_label_past_the_page_edge_stays_on_the_page(u: float, v: float) -> None:
    fig = plt.figure(figsize=(4, 3), dpi=100)
    ax = fig.add_axes((0.15, 0.15, 0.7, 0.7))
    draw_page_labels(fig, ax, (0.15, 0.15, 0.7, 0.7), [{"text": "(a)", "u": u, "v": v}])
    clear_labels_of_titles(fig)
    fig.canvas.draw()
    box = fig.texts[0].get_window_extent()
    assert box.x0 >= -0.5 and box.y0 >= -0.5
    assert box.x1 <= 400.5 and box.y1 <= 300.5
    plt.close(fig)

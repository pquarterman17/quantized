"""``skip_rows`` (audit row C61, every n-th row): the line joins the kept points."""

from __future__ import annotations

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_marks import draw_marked_series  # noqa: E402
from quantized.calc.figure_skip_rows import drop_skipped_rows  # noqa: E402


def test_the_named_rows_are_removed_and_a_bad_list_is_ignored() -> None:
    x = np.arange(6, dtype=float)
    y = x * 10
    xs, ys = drop_skipped_rows(x, y, {"skip_rows": [1, 2, 4]})
    assert xs.tolist() == [0, 3, 5] and ys.tolist() == [0, 30, 50]
    for bad in (
        None,
        {},
        {"skip_rows": []},
        {"skip_rows": [99, -1, True, "a"]},
        {"skip_rows": "x"},
    ):
        out = drop_skipped_rows(x, y, bad)
        assert out[0] is x and out[1] is y


def test_the_drawn_line_joins_the_kept_points_and_still_breaks_at_a_missing_cell() -> None:
    fig, ax = plt.subplots()
    x = np.arange(8, dtype=float)
    y = np.array([0, 1, 2, np.nan, 4, 5, 6, 7], dtype=float)  # row 3 is a missing cell
    line, _ = draw_marked_series(ax, x, y, "s", {}, {"skip_rows": [1, 5]})
    assert line.get_xdata().tolist() == [0, 2, 3, 4, 6, 7]  # rows 1 and 5 left out
    assert np.isnan(line.get_ydata()[2])  # the missing cell is still there: the line breaks at it
    plt.close(fig)

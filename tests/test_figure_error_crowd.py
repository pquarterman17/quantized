"""Error bars on a dense curve are drawn so that the line reads (S18 A-4).

The average of two 6913-row spectra binds an error to every row: 6913 capped bars in full ink
over the line came out as one solid band. Bars closer than 3 CSS px are thinner, capless and
lighter; a sparse series, and one whose bar style was set on purpose, is drawn exactly as before.
"""

from __future__ import annotations

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_errorbars import apply_error_bars, crowd_alpha, crowded_bars  # noqa: E402


def _draw(n: int, style: dict | None = None) -> tuple[float, float, float | None]:
    fig, ax = plt.subplots(figsize=(6.4, 4.8))
    x = np.linspace(500, 3500, n)
    y = np.sin(x / 300.0) + 2
    (line,) = ax.plot(x, y)
    span = [{"y": {"plus": [0.1] * n, "minus": [0.1] * n}}]
    apply_error_bars(ax, x, [("A", y)], span, [line], [style] if style else None)
    bars = [c for c in ax.collections if c.__class__.__name__ == "LineCollection"][0]
    caps = [ln for ln in ax.lines if ln is not line]
    width = float(bars.get_linewidths()[0])
    alpha = bars.get_alpha()
    out = (width, float(len(caps)), None if alpha is None else float(alpha))
    plt.close(fig)
    return out


def test_dense_bars_are_thinner_capless_and_lighter() -> None:
    width, caps, alpha = _draw(6913)
    assert width == 0.5 and caps == 0
    assert alpha is not None and alpha < 0.05  # 14 bars to a pixel column: each is faint
    per_px = 6913 / (0.775 * 6.4 * 72 / 0.75)  # the default axes box
    total = 1 - (1 - alpha) ** per_px  # together they come to 30 %
    assert total == pytest.approx(0.3, abs=0.03)


def test_the_bars_of_a_pixel_column_add_up_to_thirty_percent() -> None:
    for k in (1.0, 4.0, 14.5, 100.0):
        assert 1 - (1 - crowd_alpha(k)) ** k == pytest.approx(0.3)
    assert crowd_alpha(0.3) == pytest.approx(0.3)


def test_a_sparse_series_is_drawn_as_before() -> None:
    width, caps, alpha = _draw(20)
    assert width == 1.0 and caps == 2 and alpha is None


def test_bars_styled_on_purpose_are_never_thinned() -> None:
    width, caps, alpha = _draw(6913, {"error_width": 1.0, "error_cap": 2.0})
    assert width == 1.0 and caps == 2 and alpha is None


def test_the_rule_is_three_pixels_between_bars() -> None:
    fig, ax = plt.subplots(figsize=(6.4, 4.8))
    width_px = ax.get_position().width * 6.4 * 72 / 0.75
    few, many = int(width_px / 3.5), int(width_px / 2.5)
    assert not crowded_bars(ax, np.arange(few, dtype=float), None)
    assert crowded_bars(ax, np.arange(many, dtype=float), None)
    plt.close(fig)


def test_only_the_curves_own_points_count_not_the_rows_of_the_curves_beside_it() -> None:
    """An overlay stacks every curve's rows in one table: 20 bars beside a 7,000-point curve are
    sparse, as on screen (``lib/errorBarCrowd.ts`` counts the same way)."""
    fig, ax = plt.subplots(figsize=(6.4, 4.8))
    x = np.concatenate([np.linspace(0, 10, 7000), np.linspace(0, 10, 20)])
    y = np.where(np.arange(7020) < 7000, np.nan, 1.0)
    (line,) = ax.plot(x, y)
    err = [None] * 7000 + [0.1] * 20
    apply_error_bars(ax, x, [("A", y)], [{"y": {"plus": err, "minus": err}}], [line], None)
    bars = [c for c in ax.collections if c.__class__.__name__ == "LineCollection"][0]
    assert float(bars.get_linewidths()[0]) == 1.0 and bars.get_alpha() is None
    plt.close(fig)

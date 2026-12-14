"""A log axis over hundreds of decades labels a thinned handful of decades (screen and export).

The screen's twin is ``frontend/src/lib/logTicks.test.ts`` ("a log axis over hundreds of decades").
"""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc.figure_log_ticks import LogMajorLocator, LogMinorLocator, LogTickLabels  # noqa: E402


def _labels(lo: float, hi: float, height_px: float) -> list[str]:
    fig = plt.figure(figsize=(4, height_px / 96.0), dpi=96)
    ax = fig.add_axes((0.2, 0.1, 0.7, 0.8))
    ax.set_yscale("log")
    ax.set_ylim(lo, hi)
    ax.yaxis.set_major_locator(LogMajorLocator())
    ax.yaxis.set_minor_locator(LogMinorLocator())
    ax.yaxis.set_major_formatter(LogTickLabels(False))
    fig.canvas.draw()
    out = [t.get_text() for t in ax.get_yticklabels() if t.get_text()]
    plt.close(fig)
    return out


def test_six_hundred_decades_still_label_a_few_decades() -> None:
    texts = _labels(1e-300, 1e300, 400)
    assert 5 <= len(texts) <= 30
    assert r"$\mathdefault{1}$" in texts  # anchored on 10^0, as on screen


def test_labels_thin_with_the_span() -> None:
    narrow = _labels(1e-5, 1e5, 400)
    wide = _labels(1e-300, 1e300, 400)
    assert len(wide) <= 30
    assert len(narrow) >= 5

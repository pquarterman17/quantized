"""An export is the same file whatever matplotlibrc the machine has.

Layout is measured at the figure's own dpi, which a host ``figure.dpi`` used to
set: a tick, a legend or a table could then be placed for one size of text and
saved at another.
"""

from __future__ import annotations

from typing import Any

import matplotlib
import numpy as np

from quantized.calc.figure import render_figure


def _png(dpi: float, **kwargs: Any) -> bytes:
    x = np.linspace(0.0, 10.0, 400)
    rng = np.random.default_rng(1)
    series = [(f"s{k}", np.sin(x + k) * 2 + k * 0.3 + rng.normal(0, 0.5, x.size)) for k in range(9)]
    with matplotlib.rc_context({"figure.dpi": dpi}):
        return render_figure(x, series, fmt="png", dpi=100, **kwargs)


def test_a_host_figure_dpi_does_not_move_the_layout() -> None:
    assert _png(200.0) == _png(100.0)
    legend = {"legend": {"show": True, "loc": "outside right"}}
    assert _png(200.0, overrides=legend) == _png(100.0, overrides=legend)

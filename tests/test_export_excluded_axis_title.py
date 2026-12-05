"""A grey "(excluded)" companion never names the automatic Y title (the screen says "Signal")."""

from __future__ import annotations

import numpy as np

from quantized.calc.plotting import PlotSeries
from quantized.routes.export_figures_labels import solo_axis_label


def _s(label: str, unit: str = "mV") -> PlotSeries:
    return PlotSeries(label=label, unit=unit, values=np.zeros(2), axis=0)


def test_the_companion_is_not_counted() -> None:
    series = [_s("Signal"), _s("Signal (excluded)")]
    assert solo_axis_label(None, ["Signal", "Signal (excluded)"], series, 0) == "Signal"


def test_two_real_series_still_share_a_title() -> None:
    series = [_s("A"), _s("B"), _s("A (excluded)"), _s("B (excluded)")]
    names = ["A", "B", "A (excluded)", "B (excluded)"]
    assert solo_axis_label(None, names, series, 0) == "A, B (mV)"


def test_the_companion_with_a_unit_is_not_counted() -> None:
    # The unit follows the suffix in the companion's legend name ("Signal (excluded) (mV)").
    series = [_s("Signal"), _s("Signal (excluded)")]
    names = ["Signal (mV)", "Signal (excluded) (mV)"]
    assert solo_axis_label(None, names, series, 0) == "Signal (mV)"

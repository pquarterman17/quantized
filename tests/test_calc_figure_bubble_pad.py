"""Bubble axis padding in the export (mirror of ``frontend/src/lib/bubblePad.ts``).

An autoscaled linear axis is widened so the largest ``size_by`` bubble fits;
explicit limits, log axes and a view not covering every bubble keep their
bounds, as on screen.
"""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure import draw_series_axes  # noqa: E402
from quantized.calc.figure_bubble_pad import pad_for_radius  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402

X = np.array([0.0, 5.0, 10.0])
Y = [0.0, 5.0, 10.0]
SPEC = {"color": "#ff0000", "size_by": [0.0, 1.0, 2.0], "size_range": [4.0, 14.0]}


def _axes(spec: dict[str, object] = SPEC, ov: dict[str, object] | None = None, **kw: object):
    fig, ax = plt.subplots(figsize=(6, 4))
    draw_series_axes(
        fig, ax, X, [("A", Y)], st=figure_style("aps"), ov=ov or {}, series_styles=[spec], **kw
    )
    return ax


def test_pad_for_radius_leaves_the_radius_of_room() -> None:
    lo, hi = pad_for_radius(0.0, 10.0, 0.0, 10.0, 7.0, 600.0)
    m = 7.0 * (hi - lo) / 600.0
    assert lo == pytest.approx(-m, abs=1e-6)
    assert hi == pytest.approx(10.0 + m, abs=1e-6)
    assert pad_for_radius(0.0, 10.0, 0.0, 10.0, 7.0, 20.0) == (0.0, 10.0)  # cannot fit
    assert pad_for_radius(0.0, 10.0, 0.0, 10.0, 0.0, 600.0) == (0.0, 10.0)


def test_an_autoscaled_axis_is_widened_for_the_biggest_bubble() -> None:
    ax = _axes()
    lo, hi = ax.get_xlim()
    assert lo < -0.1 and hi > 10.1
    # the edge bubble (14 pt diameter) fits inside the axes frame
    pts_per_unit = ax.bbox.width * 72.0 / ax.figure.dpi / (hi - lo)
    assert (0.0 - lo) * pts_per_unit >= 7.0 - 1e-6
    ylo, yhi = ax.get_ylim()
    assert ylo < 0.0 and yhi > 10.0


def test_without_size_by_the_axis_is_unpadded() -> None:
    ax = _axes({"color": "#ff0000"})
    assert ax.get_xlim() == (0.0, 10.0)


def test_explicit_limits_are_untouched() -> None:
    ax = _axes(ov={"x_lim": [0.0, 10.0], "y_lim": [0.0, 10.0]})
    assert ax.get_xlim() == (0.0, 10.0)
    assert ax.get_ylim() == (0.0, 10.0)


def test_a_log_axis_is_padded_in_decades() -> None:
    ax = _log({"x": [1.0, 10.0, 100.0]}, SPEC)
    lo, hi = ax.get_xlim()
    assert lo < 1.0 and hi > 100.0
    per_decade = ax.bbox.width * 72.0 / ax.figure.dpi / (np.log10(hi) - np.log10(lo))
    assert (0.0 - np.log10(lo)) * per_decade >= 7.0 - 1e-6  # the edge bubble (14 pt) fits


def _log(_unused: dict[str, list[float]], spec: dict[str, object], **kw: object):
    fig, ax = plt.subplots(figsize=(6, 4))
    draw_series_axes(
        fig, ax, np.array([1.0, 10.0, 100.0]), [("A", [1.0, 10.0, 100.0])], st=figure_style("aps"),
        ov={}, x_scale="log", series_styles=[spec], **kw,
    )
    return ax


def _marker_room_pts(ax, axis: str, log: bool) -> float:
    """Points between the outermost marker centre and the nearer frame edge."""
    line = ax.lines[0]
    lo, hi = ax.get_xlim() if axis == "x" else ax.get_ylim()
    v = np.asarray(line.get_xdata() if axis == "x" else line.get_ydata(), dtype=float)
    v = v[np.isfinite(v)]
    f = np.log10 if log else (lambda t: t)
    size = (ax.bbox.width if axis == "x" else ax.bbox.height) * 72.0 / ax.figure.dpi
    per = size / (f(hi) - f(lo))
    return min((f(v.min()) - f(lo)) * per, (f(hi) - f(v.max())) * per)


@pytest.mark.parametrize("scale", ["linear", "log"])
def test_the_outermost_marker_is_fully_inside_the_frame(scale: str) -> None:
    spec = {"color": "#ff0000", "marker": "circle", "marker_size": 9.0}
    fig, ax = plt.subplots(figsize=(6, 4))
    x = np.array([1.0, 10.0, 100.0]) if scale == "log" else X
    y = [1.0, 10.0, 100.0] if scale == "log" else Y
    draw_series_axes(fig, ax, x, [("A", y)], st=figure_style("aps"), ov={}, x_scale=scale,
                     y_scale=scale, series_styles=[spec])
    marker = ax.lines[0]
    radius = marker.get_markersize() / 2.0 + marker.get_markeredgewidth() / 2.0
    assert radius >= 4.0
    spine = max(sp.get_linewidth() for sp in ax.spines.values()) / 2.0
    for axis in ("x", "y"):  # the marker and half the frame line's width are both inside
        assert _marker_room_pts(ax, axis, scale == "log") >= radius + spine - 1e-6


def test_explicit_limits_stay_with_markers() -> None:
    spec = {"color": "#ff0000", "marker": "circle", "marker_size": 9.0}
    ax = _axes(spec, ov={"x_lim": [0.0, 10.0], "y_lim": [0.0, 10.0]})
    assert ax.get_xlim() == (0.0, 10.0) and ax.get_ylim() == (0.0, 10.0)

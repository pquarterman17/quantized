"""Screen/export fidelity: drawn date and probability ticks, divide-by text, the error band's
range and the log note."""

from __future__ import annotations

import io
import json
from typing import Any

import matplotlib.pyplot as plt
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.figure import Figure

from quantized.app import create_app
from quantized.auth import TOKEN_HEADER
from quantized.security import ALLOWED_HOSTS

DAY = 86_400
T0 = 1_700_000_000


def _render(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> tuple[Figure, list[str]]:
    seen: list[Figure] = []
    save = Figure.savefig

    def spy(fig: Figure, *a: Any, **k: Any) -> Any:
        out = save(fig, *a, **k)
        # read while the export's style (its fonts) still applies, as the file was drawn
        fig.drawn = [  # type: ignore[attr-defined]
            {name: _labelled(axis) for name, axis in (("x", ax.xaxis), ("y", ax.yaxis))}
            for ax in fig.axes
        ]
        seen.append(fig)
        return out

    monkeypatch.setattr(Figure, "savefig", spy)
    ALLOWED_HOSTS.add("testserver")
    app = create_app()
    client = TestClient(app, headers={TOKEN_HEADER: app.state.api_token})
    res = client.post("/api/export/figure", json={"fmt": "svg", **body})
    assert res.status_code == 200, res.text
    return seen[-1], json.loads(res.headers.get("x-figure-warnings") or "[]")


def _data(x: list[float], *cols: list[float], **meta: Any) -> dict[str, Any]:
    return {
        "time": x,
        "values": [list(row) for row in zip(*cols, strict=True)],
        "labels": [f"c{i}" for i in range(len(cols))],
        "units": [""] * len(cols),
        "metadata": meta,
    }


def _ticks(axis: Any) -> list[float]:
    lo, hi = sorted(axis.get_view_interval())
    return [float(v) for v in axis.get_majorticklocs() if lo <= v <= hi]


def _labelled(axis: Any) -> list[tuple[float, str]]:
    """``(position, label)`` of every major tick in view."""
    at = _ticks(axis)
    labels = dict(zip(axis.get_majorticklocs(), axis.get_majorticklabels(), strict=True))
    return [(v, labels[v].get_text()) for v in at]


def _at(fig: Any, name: str = "x", panel: int = 0) -> list[float]:
    return [v for v, _ in fig.drawn[panel][name]]


def _dates(**extra: Any) -> dict[str, Any]:
    x = [T0 + i * DAY for i in range(40)]
    return {"dataset": _data(x, list(range(40)), time_is_datetime=True), "y_keys": [0], **extra}


DRAWN = [T0 + i * 6 * DAY for i in range(7)]


def test_a_date_axis_takes_the_drawn_positions(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _render(monkeypatch, _dates(x_ticks_at=DRAWN))
    assert _at(fig) == DRAWN


@pytest.mark.parametrize(
    "extra",
    [
        {},  # batch export: no canvas
        {"x_ticks_at": DRAWN, "overrides": {"x_lim": [T0, T0 + 3 * DAY]}},  # one in view
        {"x_ticks_at": DRAWN[:3]},  # another page's: half the axis bare
    ],
)
def test_a_date_axis_keeps_its_own_ticks_otherwise(
    monkeypatch: pytest.MonkeyPatch, extra: dict[str, Any]
) -> None:
    body = {k: v for k, v in extra.items() if k != "x_ticks_at"}
    own = _at(_render(monkeypatch, _dates(**body))[0])
    assert _at(_render(monkeypatch, _dates(**extra))[0]) == own


def test_a_number_axis_ignores_positions(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {"dataset": _data([0, 1, 2, 3], [0, 1, 2, 3]), "y_keys": [0]}
    own = _ticks(_render(monkeypatch, body)[0].axes[0].xaxis)
    got = _render(monkeypatch, {**body, "x_ticks_at": [0, 1.5, 3]})[0]
    assert _ticks(got.axes[0].xaxis) == own


def test_every_drawn_probability_tick_is_labelled(monkeypatch: pytest.MonkeyPatch) -> None:
    drawn = [0.01, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99]
    p = [(i + 0.5) / 41 for i in range(40)]
    body = {
        "dataset": _data(list(range(40)), p), "y_keys": [0],
        "y_fmt": {"mode": "auto", "prob": "fraction"}, "y_ticks_at": drawn,
    }
    axis = _render(monkeypatch, body)[0].axes[0].yaxis
    assert _ticks(axis) == pytest.approx(drawn)
    shown = [t.label1.get_text() for t in axis.get_major_ticks() if t.label1.get_visible()]
    assert set(shown) == {f"{v:g}" for v in drawn}


def test_divided_labels_are_padded_like_the_canvas(monkeypatch: pytest.MonkeyPatch) -> None:
    x = [v * 1e6 for v in range(1, 21)]
    body = {
        "dataset": _data(x, list(range(20))), "y_keys": [0],
        "x_fmt": {"mode": "auto", "divide": 1e6}, "x_step": 2.5e6,
    }
    ax = _render(monkeypatch, body)[0].axes[0]
    texts = [t.get_text() for t in ax.get_xticklabels()]
    assert {"2.5", "5.0", "10.0"} <= set(texts), texts


def test_an_error_band_ranges_the_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {
        "dataset": _data(list(range(10)), [10, 20, 30, 20, 10, 20, 30, 20, 10, 20]),
        "y_keys": [0],
        "series_styles": [{"error_band": True}],
        "error_spans": [{"y": {"plus": [5] * 10, "minus": [5] * 10}}],
    }
    lo, hi = _render(monkeypatch, body)[0].axes[0].get_ylim()
    assert lo <= 5 and hi >= 35


@pytest.mark.parametrize(
    ("x_log", "count"), [(False, "3 non-positive points"), (True, "4 non-positive points")]
)
def test_the_log_note_is_the_canvas_one(
    monkeypatch: pytest.MonkeyPatch, x_log: bool, count: str
) -> None:
    # y <= 0 in rows 0, 1, 2; x <= 0 in rows 0 and 3: row 0 counts once
    body = {
        "dataset": _data([0, 1, 2, -1, 4, 5], [-1, -1, 0, 1, 2, 3]), "y_keys": [0],
        "y_log": True, "x_log": x_log,
    }
    _, warnings = _render(monkeypatch, body)
    assert warnings == [f"{count} hidden on the log axis"]


def test_the_far_marker_of_a_wide_reciprocal_axis_is_drawn_whole() -> None:
    """``figure_edge_symbols`` already does this; pinned here for the screen/export audit."""
    x = [820 ** (i / 39) for i in range(40)]
    body = {
        "dataset": _data(x, [*[1.0] * 39, 2.0]), "y_keys": [0], "x_scale": "reciprocal",
        "series_styles": [{"marker": True, "marker_size": 8, "line": "none", "color": "#ff0000"}],
        "overrides": {"legend": {"show": False}}, "fmt": "png", "dpi": 100,
    }
    ALLOWED_HOSTS.add("testserver")
    app = create_app()
    res = TestClient(app, headers={TOKEN_HEADER: app.state.api_token}).post(
        "/api/export/figure", json=body
    )
    rgb = plt.imread(io.BytesIO(res.content))[:, :, :3]
    red = (rgb[:, :, 0] > 0.9) & (rgb[:, :, 1] < 0.2) & (rgb[:, :, 2] < 0.2)
    rows, cols = np.nonzero(red)
    top = cols[rows < rows.min() + 20]  # the lone far point, at y = 2
    assert top.max() - top.min() >= 9  # 8 pt at 100 dpi is 11 px; half of it were 6


def test_a_typed_range_narrower_than_the_canvas_gets_its_own_ticks(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    lim = {"overrides": {"x_lim": [T0, T0 + 13 * DAY]}}
    own = _ticks(_render(monkeypatch, _dates(**lim))[0].axes[0].xaxis)
    got = _ticks(_render(monkeypatch, _dates(x_ticks_at=DRAWN, **lim))[0].axes[0].xaxis)
    assert got == own


def test_an_anchored_divided_axis_keeps_its_exact_labels(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {
        "dataset": _data(list(range(21)), list(range(21))), "y_keys": [0],
        "x_fmt": {"mode": "auto", "divide": 2, "anchor": 0.5}, "x_step": 5,
    }
    texts = [t.get_text() for t in _render(monkeypatch, body)[0].axes[0].get_xticklabels()]
    assert "0.25" in texts and "2.75" in texts, texts


def test_a_band_on_a_turned_plot_keeps_each_axis_its_own_range(monkeypatch: pytest.MonkeyPatch) -> None:
    x = [1000.0 + i for i in range(10)]
    body = {
        "dataset": _data(x, [10, 20, 30, 20, 10, 20, 30, 20, 10, 20]), "y_keys": [0],
        "series_styles": [{"error_band": True}],
        "error_spans": [{"y": {"plus": [5] * 10, "minus": [5] * 10}}],
        "overrides": {"exchange_xy": True},
    }
    ax = _render(monkeypatch, body)[0].axes[0]
    assert ax.get_xlim()[1] < 100 and ax.get_ylim()[0] > 900


def test_error_caps_and_blank_rows_are_not_counted(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {
        "dataset": _data([0, 1, 2, 3, 4, 5], [-1, 0, 1, 2, 3, 4]), "y_keys": [0], "y_log": True,
        "error_spans": [{"y": {"plus": [2] * 6, "minus": [2] * 6}}],
    }
    _, warnings = _render(monkeypatch, body)
    assert "2 non-positive points hidden on the log axis" in warnings, warnings


@pytest.mark.parametrize("y2", [False, True])
def test_a_date_y_axis_takes_the_unpadded_canvas_positions(
    monkeypatch: pytest.MonkeyPatch, y2: bool
) -> None:
    dates = [float(T0 + i * DAY) for i in range(40)]
    drawn = [T0 + i * 13 * DAY for i in range(4)]  # the canvas' range is exactly the data
    body: dict[str, Any] = {
        "dataset": _data(list(range(40)), list(range(40)), dates),
        "y_keys": [0, 1] if y2 else [1],
        **({"y2_keys": [1], "y2_time": {"kind": "date"}, "y2_ticks_at": drawn}
           if y2 else {"y_time": {"kind": "date"}, "y_ticks_at": drawn}),
    }
    fig = _render(monkeypatch, body)[0]
    assert _at(fig, "y", 1 if y2 else 0) == drawn


def test_a_blank_x_still_counts_its_hidden_y(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {"dataset": _data([None, 1, 2, 3], [-1, 0, 1, 2]), "y_keys": [0], "y_log": True}
    _, warnings = _render(monkeypatch, body)
    assert "2 non-positive points hidden on the log axis" in warnings, warnings


def test_a_widened_date_x_gets_its_own_ticks(monkeypatch: pytest.MonkeyPatch) -> None:
    drawn = [T0 + i * 4 * DAY for i in range(10)]
    lim = {"overrides": {"x_lim": [T0 - 6 * DAY, T0 + 45 * DAY]}}
    own = _ticks(_render(monkeypatch, _dates(**lim))[0].axes[0].xaxis)
    got = _ticks(_render(monkeypatch, _dates(x_ticks_at=drawn, **lim))[0].axes[0].xaxis)
    assert got == own


@pytest.mark.parametrize(
    ("x", "divide", "shown"),
    [
        ([1 + i / 10 for i in range(41)], 0.01, ["100", "125", "167", "250", "500"]),
        ([1000 + i * 100 for i in range(41)], 1000, ["1", "1.25", "1.67", "2.5", "5"]),
    ],
)
def test_a_reciprocal_axis_under_divide_by_reads_as_the_screen(
    monkeypatch: pytest.MonkeyPatch, x: list[float], divide: float, shown: list[str]
) -> None:
    body = {
        "dataset": _data(x, x),
        "y_keys": [0],
        "x_scale": "reciprocal",
        "x_fmt": {"mode": "auto", "digits": 2, "divide": divide},
    }
    fig, _ = _render(monkeypatch, body)
    axis = fig.axes[0].xaxis
    lo, hi = sorted(axis.get_view_interval())
    pairs = zip(axis.get_majorticklocs(), axis.get_majorticklabels(), strict=True)
    assert [t.get_text() for v, t in pairs if lo <= v <= hi] == shown


@pytest.mark.parametrize("style", ["default", "web"])
def test_a_date_axis_keeps_its_own_ticks_when_the_drawn_ones_would_label_fewer(
    monkeypatch: pytest.MonkeyPatch, style: str
) -> None:
    """Six drawn ticks 10 min apart: on this page the long first label costs every second one,
    leaving 3 (web: 2) where the export's own 15 min ticks keep 4 (web: 3)."""
    x = [float(T0 + 90 * i) for i in range(40)]
    body = {
        "dataset": _data(x, list(range(40)), time_is_datetime=True),
        "y_keys": [0],
        "style": style,
        "x_fmt": {"mode": "auto", "digits": 2, "labelChars": 8},
    }
    drawn = [float(T0 + 600 * i) for i in range(6)]
    plain = _render(monkeypatch, body)[0].drawn[0]["x"]  # type: ignore[attr-defined]
    hinted = _render(monkeypatch, {**body, "x_ticks_at": drawn})[0]
    assert hinted.drawn[0]["x"] == plain  # type: ignore[attr-defined]
    assert sum(1 for _, t in plain if t) >= 3


@pytest.mark.parametrize("connect", ["spline", "bspline", "monotone"])
@pytest.mark.parametrize("axis", ["x", "y"])
def test_the_log_note_counts_a_fitted_connectors_rows_not_its_path(
    monkeypatch: pytest.MonkeyPatch, connect: str, axis: str
) -> None:
    x = [float(i - 4) if axis == "x" else float(i + 1) for i in range(20)]
    y = [float(i + 1) if axis == "x" else float(i - 10) for i in range(20)]
    body = {
        "dataset": _data(x, y),
        "y_keys": [0],
        "series_styles": [{"connect": connect}],
        f"{axis}_log": True,
    }
    _, warnings = _render(monkeypatch, body)
    hidden = sum(1 for v in (x if axis == "x" else y) if v <= 0)  # 5 of x, 11 of y
    assert f"{hidden} non-positive points hidden on the log axis" in warnings, warnings


@pytest.mark.parametrize("turned", [False, True])
def test_the_value_range_beside_a_log_x_with_non_positive_x_is_the_screens(
    monkeypatch: pytest.MonkeyPatch, turned: bool
) -> None:
    x = [-2 + i / 2 for i in range(40)]
    y = [20 + 10 * float(np.sin(i / 5)) for i in range(40)]
    body = {"dataset": _data(x, y), "y_keys": [0], "x_scale": "log"}
    if turned:
        body["overrides"] = {"exchange_xy": True}
    ax = _render(monkeypatch, body)[0].axes[0]
    # uPlot's rangeNum of the drawn rows (x > 0), by hand: 10.0..30.0 less and more a tenth
    assert list(ax.get_xlim() if turned else ax.get_ylim()) == [8.0, 32.0]


def test_the_error_band_of_a_turned_plot_is_turned_and_ranges_the_value_axis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    x = [float(i) for i in range(11)]
    y = [10 + 2 * v for v in x]  # 10..30
    body = {
        "dataset": _data(x, y, [3.0] * 11),
        "y_keys": [0],
        "series_styles": [{"error_band": True}],
        "error_spans": [{"y": {"plus": [3] * 11, "minus": [3] * 11}}],
        "overrides": {"exchange_xy": True},
    }
    ax = _render(monkeypatch, body)[0].axes[0]
    verts = ax.patches[0].get_path().vertices
    assert (verts[:, 0].min(), verts[:, 0].max()) == (7.0, 33.0)  # values +- 3 along X
    assert (verts[:, 1].min(), verts[:, 1].max()) == (0.0, 10.0)
    lo, hi = ax.get_xlim()
    assert lo <= 7 and hi >= 33


def test_large_divided_labels_are_plain_digits(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {
        "dataset": _data([0, 1, 2, 3, 4], [i * 2.5e7 for i in range(5)]),
        "y_keys": [0],
        "y_fmt": {"mode": "auto", "digits": 2, "divide": 4},
    }
    labels = [t for _, t in _render(monkeypatch, body)[0].drawn[0]["y"]]  # type: ignore[attr-defined]
    assert "25000000" in labels and not any("e" in t for t in labels), labels

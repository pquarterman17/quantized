"""Screen/export fidelity: drawn date and probability ticks, divide-by text, the error band's
range, the log note and the far-end marker of a reciprocal axis."""

from __future__ import annotations

import json
from typing import Any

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


def _dates(**extra: Any) -> dict[str, Any]:
    x = [T0 + i * DAY for i in range(40)]
    return {"dataset": _data(x, list(range(40)), time_is_datetime=True), "y_keys": [0], **extra}


DRAWN = [T0 + i * 6 * DAY for i in range(7)]


def test_a_date_axis_takes_the_drawn_positions(monkeypatch: pytest.MonkeyPatch) -> None:
    fig, _ = _render(monkeypatch, _dates(x_ticks_at=DRAWN))
    assert _ticks(fig.axes[0].xaxis) == DRAWN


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
    own = _ticks(_render(monkeypatch, _dates(**body))[0].axes[0].xaxis)
    assert _ticks(_render(monkeypatch, _dates(**extra))[0].axes[0].xaxis) == own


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


def _wide(**extra: Any) -> dict[str, Any]:
    x = [820 ** (i / 39) for i in range(40)]
    return {
        "dataset": _data(x, list(range(40))), "y_keys": [0], "x_scale": "reciprocal",
        "series_styles": [{"marker": True, "marker_size": 8, "line": "none"}], **extra,
    }


def test_the_far_marker_of_a_wide_reciprocal_axis_is_not_cut(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig, _ = _render(monkeypatch, _wide())
    line = fig.axes[0].lines[0]
    box = line.get_clip_box()
    frame = fig.axes[0].bbox
    assert box.x1 > frame.x1  # only the far end is open
    assert np.allclose([box.x0, box.y0, box.y1], [frame.x0, frame.y0, frame.y1])
    assert np.isclose(fig.axes[0].get_xlim()[1], 8200)  # the range is unchanged


@pytest.mark.parametrize(
    "extra",
    [{"overrides": {"x_lim": [1, 100]}}, {"x_scale": "linear"}],
)
def test_other_axes_still_clip_their_markers(
    monkeypatch: pytest.MonkeyPatch, extra: dict[str, Any]
) -> None:
    fig, _ = _render(monkeypatch, _wide(**extra))
    line, frame = fig.axes[0].lines[0], fig.axes[0].bbox
    assert line.get_clip_on() and np.allclose(line.get_clip_box().extents, frame.extents)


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


def test_a_band_on_a_turned_plot_does_not_range_the_axes(monkeypatch: pytest.MonkeyPatch) -> None:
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

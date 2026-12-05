"""Break gap / share / own step -- screen == export, the BACKEND half.

``frontend/src/lib/axisBreakLookFixture.test.ts`` freezes what the canvas' model
(``lib/axisBreakLook.ts``) answers in ``tests/fixtures/wire/axis_break_look.json``;
``calc.axis_break_look`` must answer the same.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.axis_break_look import (
    break_model,
    model_auto_range,
    model_backward,
    model_forward,
    model_ticks,
    read_break_look,
)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "axis_break_look.json"
CASES: list[dict[str, Any]] = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_export_model_answers_what_the_canvas_does(case: dict[str, Any]) -> None:
    breaks = [(float(lo), float(hi)) for lo, hi in case["breaks"]]
    m = break_model(breaks, case["rows"], *case["data"])
    assert m.gaps == pytest.approx(case["gaps"], rel=1e-11)
    assert m.slopes == pytest.approx(case["slopes"], rel=1e-11)
    fwd = model_forward(case["samples"], m)
    assert fwd.tolist() == pytest.approx(case["forward"], rel=1e-10)
    assert model_backward(fwd, m).tolist() == pytest.approx(case["backward"], rel=1e-9, abs=1e-9)
    assert model_ticks(*case["view"], m, case["step"]) == case["ticks"]
    assert list(model_auto_range(*case["data"], m)) == pytest.approx(case["autoRange"], rel=1e-10)


def test_a_saved_value_is_read_by_the_breaks_own_from() -> None:
    raw = {"rows": [{"at": 990, "gap": 5}, {"at": 12, "gap": -1, "share": 95, "step": 0}]}
    assert read_break_look(raw, [(12.0, 990.0)]) == (False, [None])
    assert read_break_look({"one": True, "rows": [{"at": 12, "step": 3}]}, [(12.0, 990.0)]) == (
        True,
        [{"step": 3.0}],
    )


# -- the render: the real route draws the typed look ---------------------------------


def _frac(ax: Any, y: float) -> float:
    return float(ax.transAxes.inverted().transform(ax.transData.transform((0.0, y)))[1])


def _render(monkeypatch: pytest.MonkeyPatch, look: dict[str, Any] | None) -> Any:
    import matplotlib.figure
    from fastapi.testclient import TestClient

    from quantized.app import app

    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    fmt: dict[str, Any] = {"mode": "auto", "digits": 2, "breaks": [[12, 990]]}
    if look is not None:
        fmt["breakLook"] = look
    body = {
        "dataset": {
            "time": [0.0, 1.0, 2.0, 3.0, 4.0, 5.0],
            "values": [
                [2.0, 1000.0],
                [4.0, 1002.0],
                [6.0, 1004.0],
                [8.0, 1006.0],
                [10.0, 1008.0],
                [12.0, 1010.0],
            ],
            "labels": ["low", "high"],
            "units": ["", ""],
            "metadata": {},
        },
        "y_keys": [0, 1],
        "fmt": "svg",
        "y_fmt": fmt,
    }
    r = TestClient(app).post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1].axes[0]


def test_the_export_draws_the_typed_gap_and_share(monkeypatch: pytest.MonkeyPatch) -> None:
    plain = _render(monkeypatch, None)
    typed = _render(monkeypatch, {"rows": [{"at": 12, "gap": 20, "share": 30}]})
    lo, hi = typed.get_ylim()
    # The gap stands for 20 percent of the axis the data span; the part after the break takes 30.
    assert 0.15 < _frac(typed, 990.0) - _frac(typed, 12.0) < 0.22
    assert 0.25 < (_frac(typed, 1010.0) - _frac(typed, 990.0)) < 0.34
    assert _frac(plain, 990.0) - _frac(plain, 12.0) < 0.08
    assert lo < 2.0 and hi > 1010.0
    assert not any(12 < t < 990 for t in typed.get_yticks())


def test_an_own_step_ticks_the_part_after_the_break(monkeypatch: pytest.MonkeyPatch) -> None:
    ax = _render(monkeypatch, {"rows": [{"at": 12, "step": 5}]})
    ticks = [float(t) for t in ax.get_yticks()]
    upper = [t for t in ticks if t > 990]
    assert upper and all(abs(t / 5 - round(t / 5)) < 1e-9 for t in upper)


# -- a broken X axis as ONE axis ---------------------------------------------------------


def _render_x(monkeypatch: pytest.MonkeyPatch, x_fmt: dict[str, Any]) -> tuple[Any, Any]:
    import matplotlib.figure
    from fastapi.testclient import TestClient

    from quantized.app import app

    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    body = {
        "dataset": {
            "time": [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 1000.0, 1001.0, 1002.0],
            "values": [[v] for v in (1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0)],
            "labels": ["s"],
            "units": [""],
            "metadata": {},
        },
        "y_keys": [0],
        "fmt": "svg",
        "x_fmt": x_fmt,
    }
    r = TestClient(app, base_url="http://127.0.0.1").post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    fig = kept[-1]
    return fig, fig.axes[0]


def _xfrac(ax: Any, x: float) -> float:
    return float(ax.transAxes.inverted().transform(ax.transData.transform((x, 0.0)))[0])


def test_x_breaks_as_one_axis_when_asked(monkeypatch: pytest.MonkeyPatch) -> None:
    fmt = {"mode": "auto", "digits": 2, "breaks": [[6, 999]], "breakLook": {"one": True}}
    _fig, ax = _render_x(monkeypatch, fmt)
    assert ax.get_xscale() == "function"
    assert 0 < _xfrac(ax, 999.0) - _xfrac(ax, 6.0) < 0.08
    assert _xfrac(ax, 5.0) - _xfrac(ax, 0.0) > 0.25
    assert not any(6 < t < 999 for t in ax.get_xticks())
    assert len([ln for ln in ax.lines if ln.get_label() == "_axis_break"]) == 1


def test_an_x_break_without_the_flag_is_left_to_the_panels(monkeypatch: pytest.MonkeyPatch) -> None:
    _fig, ax = _render_x(monkeypatch, {"mode": "auto", "digits": 2, "breaks": [[6, 999]]})
    assert ax.get_xscale() == "linear"


def test_a_value_in_the_elided_x_stretch_is_named(monkeypatch: pytest.MonkeyPatch) -> None:
    fmt = {"mode": "auto", "digits": 2, "breaks": [[3.5, 999]], "breakLook": {"one": True}}
    fig, _ax = _render_x(monkeypatch, fmt)
    texts = [t.get_text() for t in fig.texts]
    assert any(
        "lie inside an elided stretch" in t and t.startswith("2 plotted values") for t in texts
    )


def test_a_finely_stepped_part_keeps_its_decimals(monkeypatch: pytest.MonkeyPatch) -> None:
    fmt = {
        "mode": "auto",
        "digits": 2,
        "breaks": [[6, 999]],
        "breakLook": {"one": True, "rows": [{"at": 6, "step": 0.5}]},
    }
    fig, ax = _render_x(monkeypatch, fmt)
    fig.canvas.draw()
    labels = [t.get_text() for t in ax.get_xticklabels()]
    # the half-step numbers of the far piece stand on each other in a figure this size, so the
    # export thins them to an even step (never two on the same place); each keeps its decimal
    far = [t for t in labels if float(t) >= 999]
    assert len(far) >= 2 and all("." in t for t in far)
    assert set(far) <= {"999.5", "1000.0", "1000.5", "1001.0", "1001.5", "1002.0"}


# -- the export reads as the canvas does: range, drawn rows, bars ----------------------------

XCASES: list[dict[str, Any]] = json.loads(FIXTURE.read_text(encoding="utf-8"))["x_cases"]


@pytest.mark.parametrize("case", XCASES, ids=[c["name"] for c in XCASES])
def test_the_drawn_rows_size_the_model_as_the_canvas_does(case: dict[str, Any]) -> None:
    """A hidden curve (the export holds none), an overlay and a row with no y never count."""
    from quantized.calc.axis_x_breaks import drawn_x
    from quantized.calc.figure_overlay_scale import OVERLAY_STYLE_KEY

    keep = [i for i, h in enumerate(case["hidden"]) if not h]
    series = [("s", [float("nan") if v is None else v for v in case["ys"][i]]) for i in keep]
    styles = [{OVERLAY_STYLE_KEY: True} if case["overlay"][i] else None for i in keep]
    xs = drawn_x(case["x"], series, styles)
    assert [float(xs.min()), float(xs.max())] == case["extent"]
    breaks = [(float(lo), float(hi)) for lo, hi in case["breaks"]]
    m = break_model(breaks, case["rows"], float(xs.min()), float(xs.max()))
    assert model_forward(case["samples"], m).tolist() == pytest.approx(case["forward"], rel=1e-10)


X_ROWS = [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 100.0, 101.0, 102.0, 103.0, 104.0]


def _render_xy(
    monkeypatch: pytest.MonkeyPatch,
    look: dict[str, Any] | None,
    styles: list[dict[str, Any] | None] | None = None,
    extra: dict[str, Any] | None = None,
    ys: int = 2,
    tail: bool = False,
) -> tuple[Any, Any]:
    import matplotlib.figure
    from fastapi.testclient import TestClient

    from quantized.app import app

    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    fmt: dict[str, Any] = {"mode": "auto", "digits": 2, "breaks": [[6, 99]]}
    if look is not None:
        fmt["breakLook"] = look
    body = {
        "dataset": {
            "time": X_ROWS + ([120.0, 121.0] if tail else []),
            "values": [[2.0 + i % 6, 1.0 + i % 3][:ys] for i in range(len(X_ROWS))]
            + ([[None] * ys] * 2 if tail else []),
            "labels": ["a", "b"][:ys],
            "units": [""] * ys,
            "metadata": {},
        },
        "y_keys": list(range(ys)),
        "fmt": "svg",
        "x_fmt": fmt,
        **({"series_styles": styles} if styles else {}),
        **(extra or {}),
    }
    r = TestClient(app, base_url="http://127.0.0.1").post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    fig = kept[-1]
    return fig, fig.axes[0]


ONE = {"one": True}
TYPED = {"one": True, "rows": [{"at": 6, "gap": 15, "share": 50}]}


def test_the_automatic_x_range_is_the_drawn_rows_with_no_margin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _fig, ax = _render_xy(monkeypatch, ONE)
    assert ax.get_xlim() == pytest.approx((0.0, 104.0))
    _fig, ax = _render_xy(monkeypatch, ONE, extra={"overrides": {"x_reversed": True}})
    assert ax.get_xlim() == pytest.approx((104.0, 0.0))
    # rows with no y at the end draw nothing and range nothing, with a typed share or without
    _fig, ax = _render_xy(monkeypatch, TYPED, tail=True, extra={"x_step_hint": 2})
    assert ax.get_xlim() == pytest.approx((0.0, 104.0))
    assert 0.44 < _xfrac(ax, 104.0) - _xfrac(ax, 99.0) < 0.52
    # a typed limit stays as typed
    _fig, ax = _render_xy(monkeypatch, ONE, extra={"overrides": {"x_lim": [-3.0, 110.0]}})
    assert ax.get_xlim() == pytest.approx((-3.0, 110.0))


def test_bars_get_half_a_slot_of_room_and_a_line_beside_them_adds_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    both = [{"bars": True}, None]
    _fig, ax = _render_xy(monkeypatch, ONE, both)
    assert ax.get_xlim() == pytest.approx((-0.5, 104.5))
    _fig, ax = _render_xy(monkeypatch, ONE, [{"bars": True}, {"bars": True}])
    assert ax.get_xlim() == pytest.approx((-0.5, 104.5))


def _bar_edges(ax: Any) -> list[tuple[float, float]]:
    out = []
    for c in ax.containers:
        for p in getattr(c, "patches", ()):
            a = ax.transAxes.inverted().transform(ax.transData.transform((p.get_x(), 0.0)))[0]
            b = ax.transAxes.inverted().transform(
                ax.transData.transform((p.get_x() + p.get_width(), 0.0))
            )[0]
            out.append((float(a), float(b)))
    return out


def test_bars_only_read_the_typed_gap_and_share(monkeypatch: pytest.MonkeyPatch) -> None:
    bars = [{"bars": True}, {"bars": True}]
    _fig, ax = _render_xy(monkeypatch, TYPED, bars)
    assert 0.12 < _xfrac(ax, 99.0) - _xfrac(ax, 6.0) < 0.18  # the typed 15 percent gap
    # the part after the break takes half of the axis the data span (bars add half a slot each side)
    assert 0.44 < (_xfrac(ax, 104.0) - _xfrac(ax, 99.0)) < 0.52


def test_every_bar_is_one_width_on_paper(monkeypatch: pytest.MonkeyPatch) -> None:
    """The canvas draws every bar one pixel width (a share of the smallest gap on the axis);
    matplotlib's width is in data units, which would widen the bars in a stretched part."""
    for styles in ([{"bars": True}, {"bars": True}], [{"bars": True, "bar_side": True}] * 2):
        _fig, ax = _render_xy(monkeypatch, TYPED, styles)
        widths = [b - a for a, b in _bar_edges(ax)]
        assert max(widths) - min(widths) < 1e-9
        assert widths[0] > 0.01


def test_a_horizontal_bar_plot_keeps_its_plain_x(monkeypatch: pytest.MonkeyPatch) -> None:
    _fig, ax = _render_xy(monkeypatch, ONE, [{"bars": "horizontal"}, None])
    assert not [ln for ln in ax.lines if ln.get_label() == "_axis_break"]


def test_value_labels_and_error_bars_sit_on_the_redrawn_bars(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Both are placed from the bars, so the one paper width must carry them: a label stands over
    its bar's centre and a plain bar's error bar is drawn at that centre."""
    spans = [{"y": {"plus": [0.5] * len(X_ROWS), "minus": [0.3] * len(X_ROWS)}}, None]
    styles: list[dict[str, Any] | None] = [{"bars": True, "bar_value": "outside"}, None]
    _fig, ax = _render_xy(monkeypatch, TYPED, styles, extra={"error_spans": spans})
    centres = sorted((a + b) / 2 for a, b in _bar_edges(ax))
    labels = sorted(
        float(
            ax.transAxes.inverted().transform(ax.transData.transform((t.get_position()[0], 0)))[0]
        )
        for t in ax.texts
        if t.get_text()
    )
    assert len(labels) == len(centres) == len(X_ROWS)
    assert labels == pytest.approx(centres, abs=2e-3)
    caps = [
        float(ax.transAxes.inverted().transform(ax.transData.transform((float(seg[0][0]), 0)))[0])
        for col in ax.collections
        for seg in col.get_segments()
        if len(seg) == 2 and seg[0][0] == seg[1][0]
    ]
    assert caps
    assert all(min(abs(c - m) for m in centres) < 2e-3 for c in caps)

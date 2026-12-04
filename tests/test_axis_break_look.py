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
    assert "999.5" in labels and "1000.0" in labels

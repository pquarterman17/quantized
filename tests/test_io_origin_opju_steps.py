"""``.opju`` centred steps (ledger F-220): byte 17 of the curve record is the
line's connect code; 13 is step horizontal centre (``step: "mid"``), 14 (step
vertical centre) has no drawing and stays a plain line.

Synthetic records pin the shape; the ``realdata`` anchors read the Origin-built
``steps`` specimens (local, read in place) and compute their expectation at run
time from the record they diff against."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_plot_gates import CONNECT_OFF, PLOT_TYPE_OFF
from quantized.io.origin_project.opju_plot_kinds import apply_plot_kind


def _record(kind: int, connect: int) -> bytes:
    rec = bytearray(400)
    rec[PLOT_TYPE_OFF] = kind
    rec[CONNECT_OFF] = connect
    return bytes(rec)


def _curve() -> dict[str, str | float]:
    return {"book": "B", "x": "A", "y": "B", "style": "line"}


def test_step_horizontal_centre_is_a_mid_step_and_drops_the_line_style() -> None:
    curve = _curve()
    apply_plot_kind(curve, _record(0xC8, 13))
    assert curve["plotType"] == "step_mid"
    assert "style" not in curve


def test_step_centre_on_a_line_symbol_plot_keeps_the_style_for_its_symbols() -> None:
    """The real corpus carries 13 only on line+symbol plots (202), whose PNG
    draws the symbols on the steps: the style is kept (F-220)."""
    curve = _curve()
    curve["style"] = "line_symbol"
    apply_plot_kind(curve, _record(0xCA, 13))
    assert curve["plotType"] == "step_mid" and curve["style"] == "line_symbol"
    # NEG: the other step codes still drop the style on a 202 plot, and claim no step
    for connect in (11, 12):
        c = _curve()
        apply_plot_kind(c, _record(0xCA, connect))
        assert "style" not in c and "plotType" not in c, connect


def test_step_vertical_centre_and_spline_stay_plain_lines() -> None:
    # 14 = line.connect 10 (run at the y-midpoint): nothing draws it, so no step
    # claim; 8 = line.connect 5 (spline): NEG
    for connect in (14, 8, 1):
        curve = _curve()
        apply_plot_kind(curve, _record(0xC8, connect))
        assert "plotType" not in curve and curve["style"] == "line", connect


def test_a_centre_code_on_another_plot_type_is_not_a_step() -> None:
    for kind in (0xC9, 0xCC, 0xCB):
        curve = _curve()
        apply_plot_kind(curve, _record(kind, 13))
        assert curve.get("plotType") != "step_mid", hex(kind)


def _specimen(variant: str) -> Path:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "steps" / variant / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"steps/{variant} specimen not present")
    return path


def _plot_types(variant: str) -> list[Any]:
    path = _specimen(variant)
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=primary
    )
    return [c.get("plotType") for f in figs for c in f["curves"]]


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("variant", "expected"),
    [
        ("straight", None),
        ("step_h", "step"),
        ("step_v", "step_pre"),
        ("step_h_center", "step_mid"),
        ("step_v_center", None),  # no drawing: a plain line
        ("spline", None),  # NEG
    ],
)
def test_realdata_steps_specimens(variant: str, expected: str | None) -> None:
    """COM ``line.connect`` 2 / 7 / 8 / 9 / 10 / 5 (``oracle.json``); the five
    step records differ from ``straight`` in byte 17 alone (1 -> 11 / 12 / 13
    / 14, spline 8), and the PNG of ``step_h_center`` rises at each x-midpoint."""
    assert _plot_types(variant) == [expected]


def _bar_specimen(variant: str) -> list[dict[str, Any]]:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "one_bar_stack" / variant / "specimen.opju"
    if not path.is_file():
        pytest.skip(f"one_bar_stack/{variant} specimen not present")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=primary
    )
    return figs


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("variant", "expected"),
    [
        ("bar_1", ["bar"]),  # one stacked bar (216): Origin's PNG draws the plain horizontal bar
        ("bar_2", ["stacked_bar"] * 2),  # NEG: the stack stays a stack
        ("bar_3", ["stacked_bar"] * 3),
        ("column_1", ["column"]),  # F-101: already a column
    ],
)
def test_realdata_one_bar_stack_specimens(variant: str, expected: list[str]) -> None:
    (fig,) = _bar_specimen(variant)
    assert [c.get("plotType") for c in fig["curves"]] == expected

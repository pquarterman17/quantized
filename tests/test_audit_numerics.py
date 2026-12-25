"""Regression tests for numeric defects found by the 2026-12 audit."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from quantized.calc.corrections import apply_corrections
from quantized.calc.stats import lin_regress, t_test
from quantized.calc.stats_band import polynomial_confidence_band
from quantized.calc.stats_roc import roc_curve
from quantized.calc.stats_tests import friedman
from quantized.datastruct import DataStruct
from quantized.io.delimited import import_csv
from quantized.x_units import x_unit_of


def test_lin_regress_offset_x_high_order_is_exact() -> None:
    x = np.arange(2000.0, 2011.0)
    y = (x - 2005.0) ** 5
    r = lin_regress(x, y, order=5)
    assert r["R2"] == pytest.approx(1.0, abs=1e-12)
    assert_allclose(r["yFit"], y, atol=1e-8)
    assert_allclose(r["coeffs"][5], 1.0, rtol=1e-9)
    band = polynomial_confidence_band(x, y, x, order=5)
    assert_allclose(band["yFit"], y, atol=1e-8)


def test_lin_regress_timestamp_x_exact_line() -> None:
    x = 1.7e9 + np.arange(20.0)
    y = 3.0 + 2.0 * (x - 1.7e9)
    r = lin_regress(x, y)
    assert r["RMSE"] < 1e-9
    assert_allclose(r["coeffs"][1], 2.0, rtol=1e-12)


def test_paired_t_test_drops_whole_pairs() -> None:
    x = np.array([1.0, np.nan, 3.0, 4.0, 6.0])
    y = np.array([0.5, 2.0, np.nan, 3.0, 4.0])
    r = t_test(x, y, paired=True)
    assert r["df"] == 2.0
    assert r["meanDiff"] == pytest.approx((0.5 + 1.0 + 2.0) / 3)


@pytest.mark.parametrize("labels", [[1, 1, 0, 0], [0, 0, 1, 1], [1, 0, 1, 0]])
def test_roc_auc_of_all_tied_scores_is_half(labels: list[int]) -> None:
    r = roc_curve(np.array(labels, dtype=float), np.full(4, 0.7))
    assert r["auc"] == pytest.approx(0.5)
    assert_allclose(r["thresholds"], [np.inf, 0.7])


def test_friedman_drops_incomplete_blocks() -> None:
    a = np.array([1.0, 2.0, 3.0, np.nan])
    groups = [a, np.array([2.0, 3.0, 4.0, 1.0]), np.array([3.0, 4.0, 5.0, 2.0])]
    r = friedman(groups)
    assert r["n_blocks"] == 3
    assert r["chi2"] == pytest.approx(6.0)
    assert np.isfinite(r["p"])


def test_friedman_refuses_fewer_than_two_complete_blocks() -> None:
    nan = np.array([1.0, np.nan])
    with pytest.raises(ValueError, match="finite value in every treatment"):
        friedman([nan, nan, nan])


def _mag() -> DataStruct:
    return DataStruct.create(
        [0.0, 1000.0],
        [[1.0, 300.0], [2.0, 300.0]],
        labels=["M", "T"],
        units=["emu", "K"],
        metadata={"x_column_unit": "Oe"},
    )


@pytest.mark.parametrize(
    ("params", "unit", "other"),
    [
        ({"momentUnit": "emu/g", "sampleMass": 2.0}, "emu/g", "K/g"),
        ({"momentUnit": "emu/cm³", "sampleVolume": 2.0}, "emu/cm³", "K/cm³"),
        ({"momentUnit": "kA/m", "sampleVolume": 2.0}, "kA/m", "K/cm³"),
        ({"momentUnit": "A·m²"}, "A·m²", "1e-3*K"),
        # A replayed older record with no mass: values and label unchanged.
        ({"momentUnit": "emu/g"}, "emu", "K"),
    ],
)
def test_corrections_moment_units_follow_the_values(
    params: dict[str, Any], unit: str, other: str
) -> None:
    out = apply_corrections(_mag(), {"isMag": True, "momentColumns": "recorded", **params})
    assert list(out.units) == [unit, other]
    assert x_unit_of(out) == "Oe"


def test_corrections_field_unit_is_recorded_on_x() -> None:
    out = apply_corrections(_mag(), {"isMag": True, "fieldUnit": "T"})
    assert_allclose(out.time, [0.0, 0.1])
    assert x_unit_of(out) == "T"
    deriv = apply_corrections(
        _mag(), {"isMag": True, "fieldUnit": "T", "derivativeMode": "dY/dX"}
    )
    assert deriv.units[0] == "emu/T"


def test_corrections_refuses_an_unsupported_moment_unit() -> None:
    with pytest.raises(ValueError, match="unsupported momentUnit"):
        apply_corrections(_mag(), {"isMag": True, "momentUnit": "A/m"})


def test_pipe_table_with_us_grouped_numbers_reads_them_as_numbers(tmp_path: Path) -> None:
    path = tmp_path / "grouped.txt"
    path.write_text("x|y\n1|1,234.5\n2|2,345.5\n3|3,456.5\n", encoding="utf-8")
    ds = import_csv(path)
    assert ds.metadata["delimiter"] == "|"
    assert_allclose(ds.time, [1.0, 2.0, 3.0])
    assert_allclose(ds.values[:, 0], [1234.5, 2345.5, 3456.5])
    assert not ds.cat_levels


def _horner_u(r: dict[str, Any], x: np.ndarray) -> np.ndarray:
    u = (x - r["xCenter"]) / r["xScale"]
    out = np.zeros_like(u)
    for c in r["coeffsScaled"][::-1]:
        out = out * u + c
    return out


@pytest.mark.parametrize(
    ("x", "order"),
    [
        (np.arange(2000.0, 2011.0), 5),
        (1.7e9 + np.linspace(0.0, 86400.0, 200), 3),
        (1.7e9 + np.linspace(0.0, 86400.0, 200), 5),
    ],
)
def test_lin_regress_scaled_coefficients_reproduce_the_fit(x: np.ndarray, order: int) -> None:
    t = (x - x.mean()) / np.ptp(x)
    y = np.sin(3.0 * t) + 2.0
    r = lin_regress(x, y, order=order)
    assert_allclose(_horner_u(r, x), r["yFit"], rtol=1e-9)


def test_lin_regress_x_basis_coefficients_match_polyfit_when_well_conditioned() -> None:
    x = np.linspace(-2.0, 3.0, 30)
    y = 1.0 - 2.0 * x + 0.5 * x**3 + 0.01 * np.cos(7.0 * x)
    r = lin_regress(x, y, order=3)
    assert_allclose(r["coeffs"], np.polyfit(x, y, 3)[::-1], rtol=1e-10)
    assert_allclose(_horner_u(r, x), r["yFit"], rtol=1e-12)

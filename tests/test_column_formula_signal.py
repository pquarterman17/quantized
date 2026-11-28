"""Whole-column signal functions in headless worksheet formulas (plan item 33).

The shared wire fixture ``tests/fixtures/wire/formula_signal_headless.json``
(frozen from scipy / numpy by ``tools/freeze_signal_wire_fixture.py``) is
asserted here against ``calc/column_formula`` and by
``frontend/src/lib/formulaSignal.test.ts`` against the app's evaluator.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.column_formula import add_formula_columns, evaluate_formula, formula_problem
from quantized.datastruct import DataStruct

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "formula_signal_headless.json").read_text(
        encoding="utf-8"
    )
)


def _cell(v: float | str) -> float:
    return math.nan if v == "NaN" else float(v)


def _data(cols: dict[str, list[float | str]]) -> DataStruct:
    arrs = [[_cell(v) for v in cols[k]] for k in ("A", "B", "C")]
    return DataStruct.create(
        [_cell(v) for v in cols["x"]], np.column_stack(arrs), labels=["A", "B", "C"]
    )


DATA = _data(FX["columns"])


def test_fixture_is_populated() -> None:
    assert len(FX["cases"]) >= 40 and len(FX["refused"]) >= 10


@pytest.mark.parametrize("case", FX["cases"], ids=[c["expr"] for c in FX["cases"]])
def test_headless_matches_scipy_and_numpy(case: dict[str, object]) -> None:
    expr = str(case["expr"])
    assert formula_problem(expr) is None
    want = np.asarray([_cell(v) for v in case["values"]], float)  # type: ignore[attr-defined]
    np.testing.assert_allclose(
        evaluate_formula(DATA, expr), want, rtol=1e-9, atol=1e-12, equal_nan=True, err_msg=expr
    )


@pytest.mark.parametrize("expr", FX["app_only"])
def test_app_only_forms_are_refused_by_the_script_with_a_reason(expr: str) -> None:
    # the app takes an expression or a column as back / fwd / n; a script reads plain numbers only
    assert formula_problem(expr)


@pytest.mark.parametrize("expr", FX["refused"])
def test_malformed_calls_are_refused_with_a_reason(expr: str) -> None:
    assert formula_problem(expr)


@pytest.mark.parametrize(
    ("expr", "why"),
    [
        ("savgol(A, 4, 2)", "window must be odd"),
        ("savgol(A, 5, 5)", "order must be smaller than window"),
        ("savgol(A, 1, 0)", "window must be a whole number, 3 or more"),
        ("savgol(A, 5.5, 2)", "window must be a whole number"),
        ("savgol(A, 25, 2)", "larger than the column .24 rows."),
        ("savgol(B, 5, 2)", "blank cells"),
        ("movmax(A, 1.5, 1)", "back must be a whole number"),
        ("movavg(A, 1.5, 1)", r"movavg\(\): back must be a whole number of rows, 0 or more"),
        ("movslope(A, 1, 2.5)", r"movslope\(\): forward must be a whole number of rows"),
        ("emovavg(A, 0)", r"emovavg\(\): n must be a whole number, 1 or more"),
        ("emovavg(A, 2.5)", r"emovavg\(\): n must be a whole number, 1 or more"),
    ],
)
def test_bad_arguments_raise_naming_the_function(expr: str, why: str) -> None:
    assert formula_problem(expr) is None  # shape is fine; the VALUES are refused
    with pytest.raises(ValueError, match=why):
        evaluate_formula(DATA, expr)


def test_a_column_is_added_and_can_feed_the_next_formula() -> None:
    out = add_formula_columns(DATA, [("smooth", "savgol(A, 5, 2)"), ("peak", "cummax(D)")])
    assert out.n_channels == 5
    np.testing.assert_allclose(out.values[:, 4], np.maximum.accumulate(out.values[:, 3]))


def test_works_beside_complex_numbers() -> None:
    got = evaluate_formula(DATA, "re(complex(movmax(A, 1, 1), 0))")
    np.testing.assert_allclose(got, evaluate_formula(DATA, "movmax(A, 1, 1)"))


def test_savgol_default_is_the_repeat_boundary_unchanged() -> None:
    """Origin's "Repeat" is scipy ``mode="nearest"``; no mode must still be exactly that."""
    from scipy.signal import savgol_filter

    a = DATA.values[:, 0]
    for w, p in [(3, 0), (5, 2), (9, 3)]:
        default = evaluate_formula(DATA, f"savgol(A, {w}, {p})")
        np.testing.assert_allclose(default, savgol_filter(a, w, p, mode="nearest"), rtol=1e-12)
        named = evaluate_formula(DATA, f"savgol(A, {w}, {p}, nearest)")
        np.testing.assert_array_equal(default, named)


@pytest.mark.parametrize("mode", ["mirror", "nearest", "constant", "wrap", "interp"])
def test_savgol_modes_match_scipy(mode: str) -> None:
    from scipy.signal import savgol_filter

    a = DATA.values[:, 0]
    np.testing.assert_allclose(
        evaluate_formula(DATA, f"savgol(A, 7, 2, {mode})"),
        savgol_filter(a, 7, 2, mode=mode),
        rtol=1e-9,
        atol=1e-12,
    )


@pytest.mark.parametrize(
    "expr", ["savgol(A, 5, 2, bogus)", "savgol(A, 5, 2, 3)", "savgol(A, 5, 2, B)"]
)
def test_unknown_savgol_mode_is_refused_naming_the_choices(expr: str) -> None:
    why = formula_problem(expr)
    assert why is not None and "unknown boundary mode" in why
    assert "mirror, nearest, constant, wrap, interp" in why


def test_savgol_constant_fill_value_is_scipy_cval_and_defaults_to_zero() -> None:
    from scipy.signal import savgol_filter

    a = DATA.values[:, 0]
    for cval in (1.5, -2.5, 0.0):
        np.testing.assert_allclose(
            evaluate_formula(DATA, f"savgol(A, 7, 2, constant, {cval})"),
            savgol_filter(a, 7, 2, mode="constant", cval=cval),
            rtol=1e-12,
            atol=1e-14,
        )
    np.testing.assert_array_equal(
        evaluate_formula(DATA, "savgol(A, 7, 2, constant)"),
        evaluate_formula(DATA, "savgol(A, 7, 2, constant, 0)"),
    )


@pytest.mark.parametrize(
    ("expr", "why"),
    [
        ("savgol(A, 5, 2, mirror, 1.5)", "a fill value goes only with the constant mode"),
        ("savgol(A, 5, 2, constant, B)", "fill value after constant must be a plain number"),
        ("savgol(A, 5, 2, constant, - B)", "fill value after constant must be a plain number"),
    ],
)
def test_misplaced_fill_value_is_refused_with_a_reason(expr: str, why: str) -> None:
    got = formula_problem(expr)
    assert got is not None and why in got


@pytest.mark.parametrize(
    ("expr", "why"),
    [
        ("percfilt(A, 4, 50)", "percfilt(): window must be odd"),
        ("percfilt(A, 0, 50)", "percfilt(): window must be a whole number, 1 or more"),
        ("percfilt(A, 25, 50)", "percfilt(): window (25) is larger than the column (24 rows)"),
        ("percfilt(A, 5, 101)", "percfilt(): p must be from 0 to 100"),
        ("percfilt(B, 5, 50)", "percfilt(): the column has blank cells; fill or remove them first"),
        ("fftlow(A, 0)", "fftlow(): cutoff must be above 0 and at most 0.5 (cycles per row)"),
        ("fftlow(A, 0.6)", "fftlow(): cutoff must be above 0 and at most 0.5"),
        ("fftband(A, 0.3, 0.2)", "fftband(): low and high must satisfy 0 <= low < high <= 0.5"),
        (
            "fftband(B, 0.1, 0.2)",
            "fftband(): the column has blank cells; fill or remove them first",
        ),
    ],
)
def test_filter_values_are_refused_naming_the_function(expr: str, why: str) -> None:
    assert formula_problem(expr) is None  # the shape is fine; the VALUES are refused
    with pytest.raises(ValueError) as err:
        evaluate_formula(DATA, expr)
    assert why in str(err.value)


def test_percfilt_modes_and_rank_rule_match_scipy() -> None:
    from scipy.ndimage import percentile_filter

    a = DATA.values[:, 0]
    for mode in ("reflect", "nearest", "mirror", "constant", "wrap"):
        for pct in (0, 10, 50, 62.5, 100):
            np.testing.assert_allclose(
                evaluate_formula(DATA, f"percfilt(A, 7, {pct}, {mode})"),
                percentile_filter(a, pct, size=7, mode=mode),
                rtol=1e-12,
            )
    np.testing.assert_array_equal(
        evaluate_formula(DATA, "percfilt(A, 7, 50)"),
        evaluate_formula(DATA, "percfilt(A, 7, 50, reflect)"),
    )


def test_fft_filters_are_inclusive_at_the_cutoff_and_keep_the_mean_in_a_low_pass() -> None:
    n = 24
    wave = np.cos(2 * np.pi * 6 * np.arange(n) / n)  # component k = 6, frequency 6 / 24 = 0.25
    data = DataStruct.create(np.arange(n, dtype=float), (wave + 5.0).reshape(n, 1), labels=["A"])
    np.testing.assert_allclose(evaluate_formula(data, "fftlow(A, 0.25)"), wave + 5.0, atol=1e-12)
    np.testing.assert_allclose(evaluate_formula(data, "fftlow(A, 0.24)"), 5.0, atol=1e-12)
    np.testing.assert_allclose(evaluate_formula(data, "fftband(A, 0.25, 0.3)"), wave, atol=1e-12)
    np.testing.assert_allclose(evaluate_formula(data, "fftband(A, 0.01, 0.2)"), 0.0, atol=1e-12)


def test_lowess_matches_statsmodels_with_ties_and_unsorted_rows() -> None:
    from statsmodels.nonparametric.smoothers_lowess import lowess

    x = np.array([3, 1, 2, 2, 5, 4, 4, 4, 9, 7, 8, 6, 10, 2.5], float)
    y = np.array([2.0, 3.1, 2.5, 4.0, 3.2, 5.5, 4.4, 6.0, 5.1, 7.7, 1.0, 3.3, 2.2, 9.9])
    data = DataStruct.create(x, y.reshape(-1, 1), labels=["A"])
    order = np.argsort(x, kind="stable")
    want = np.empty(len(x))
    want[order] = lowess(
        y[order], x[order], frac=0.5, it=3, delta=0.0, is_sorted=True, return_sorted=False
    )
    np.testing.assert_allclose(
        evaluate_formula(data, "lowess(A, 0.5, 3)"), want, rtol=1e-12, atol=1e-14
    )


@pytest.mark.parametrize(
    ("expr", "why"),
    [
        ("lowess(A, 0, 3)", "lowess(): frac must be above 0 and at most 1"),
        ("lowess(A, 1.5, 3)", "lowess(): frac must be above 0 and at most 1"),
        ("lowess(A, 0.5, 1.5)", "lowess(): it must be a whole number, 0 or more"),
        ("lowess(B, 0.5, 3)", "lowess(): the column and x have blank cells"),
    ],
)
def test_lowess_values_are_refused_naming_the_function(expr: str, why: str) -> None:
    assert formula_problem(expr) is None
    with pytest.raises(ValueError) as err:
        evaluate_formula(DATA, expr)
    assert why in str(err.value)


def test_lowess_without_statsmodels_stops_with_a_clear_message(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys

    monkeypatch.setitem(sys.modules, "statsmodels.nonparametric.smoothers_lowess", None)
    with pytest.raises(ValueError, match="needs statsmodels.*stats extra"):
        evaluate_formula(DATA, "lowess(A, 0.5, 3)")

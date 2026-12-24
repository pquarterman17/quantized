"""Correction pipeline: golden parity vs MATLAB bosonPlotter.applyCorrections."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from quantized.calc.corrections import apply_corrections
from quantized.datastruct import DataStruct, level_of


def _raw(g: dict[str, Any], labels: list[str], units: list[str]) -> DataStruct:
    return DataStruct.create(
        np.asarray(g["input"]["time"], dtype=float),
        np.asarray(g["input"]["values"], dtype=float),
        labels=labels,
        units=units,
    )


@pytest.mark.golden
def test_corrections_xrd_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
) -> None:
    g = load_golden("calc_corrections_xrd.json")
    out = apply_corrections(
        _raw(g, ["I"], ["cps"]),
        {
            "xOff": 2.0, "yOff": 5.0, "bgSlope": 0.5, "bgInt": 100,
            "xTrimMin": 15, "xTrimMax": 75, "smoothEnabled": True, "smoothWindow": 5,
            "smoothMethod": "moving", "normMethod": "Peak (max=1)", "derivativeMode": "None",
        },
    )
    assert_allclose(out.time, np.asarray(g["output"]["time"], dtype=float), rtol=1e-9, atol=1e-9)
    assert_allclose(
        out.values[:, 0], np.asarray(g["output"]["values"], dtype=float), rtol=1e-9, atol=1e-9
    )


@pytest.mark.golden
def test_corrections_derivative_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
) -> None:
    g = load_golden("calc_corrections_deriv.json")
    out = apply_corrections(
        _raw(g, ["I"], ["cps"]),
        {"bgSlope": 0.5, "bgInt": 100, "derivativeMode": "dY/dX"},
    )
    assert_allclose(out.values[:, 0], np.asarray(g["output"]["values"], dtype=float),
                    rtol=1e-9, atol=1e-9)


@pytest.mark.golden
def test_corrections_magnetometry_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
) -> None:
    g = load_golden("calc_corrections_mag.json")
    out = apply_corrections(
        _raw(g, ["M"], ["emu"]),
        {
            "bgSlope": 0.001, "bgInt": 0, "isMag": True,
            "fieldUnit": "T", "momentUnit": "emu/g", "sampleMass": 2.0,
        },
    )
    # Documented departure: MATLAB's Oe->T is 1000x high (see test_calc_units);
    # the golden keeps the frozen value.
    assert_allclose(out.time, np.asarray(g["output"]["time"], dtype=float) * 1e-3,
                    rtol=1e-9, atol=1e-12)
    assert_allclose(out.values[:, 0], np.asarray(g["output"]["values"], dtype=float),
                    rtol=1e-9, atol=1e-12)


@pytest.mark.golden
def test_corrections_bg_from_file_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
) -> None:
    """BG-from-file: subtract an interpolated reference-background dataset.

    Covers applyCorrections step 4 across all three interp methods. The active
    x-range [0,10] overhangs the bg range [2,8], so the 0-fill extrapolation
    outside the bg domain is exercised; two channels cover the per-channel loop.
    """
    g = load_golden("calc_bgfromfile.json")
    active = DataStruct.create(
        np.asarray(g["input"]["active"]["time"], dtype=float),
        np.asarray(g["input"]["active"]["values"], dtype=float),
        labels=["A", "B"],
        units=["u", "u"],
    )
    bg = DataStruct.create(
        np.asarray(g["input"]["bg"]["time"], dtype=float),
        np.asarray(g["input"]["bg"]["values"], dtype=float),
        labels=["bg"],
        units=["u"],
    )
    for case in g["cases"]:
        out = apply_corrections(active, {}, bg_dataset=bg, bg_interp=case["interp"])
        exp_time = np.asarray(case["time"], dtype=float)
        exp_vals = np.asarray(case["values"], dtype=float)  # (60, 2)
        assert_allclose(out.time, exp_time, rtol=1e-9, atol=1e-9,
                        err_msg=f"time mismatch for interp={case['interp']}")
        assert_allclose(out.values, exp_vals, rtol=1e-9, atol=1e-9,
                        err_msg=f"values mismatch for interp={case['interp']}")


def test_corrections_bg_from_file_zero_fill_outside_range() -> None:
    """Outside the bg x-range the subtraction is 0, so those points pass through."""
    x = np.linspace(0.0, 10.0, 21)
    y = np.full_like(x, 100.0)
    active = DataStruct.create(x, y, labels=["I"], units=["cps"])
    bg = DataStruct.create(np.array([4.0, 5.0, 6.0]), np.array([10.0, 10.0, 10.0]))
    out = apply_corrections(active, {}, bg_dataset=bg, bg_interp="linear")
    # x < 4 and x > 6 -> 0-fill -> unchanged 100; inside [4,6] -> 100 - 10 = 90.
    inside = (x >= 4.0) & (x <= 6.0)
    assert_allclose(out.values[~inside, 0], 100.0)
    assert_allclose(out.values[inside, 0], 90.0)


def test_bound_y_uncertainty_ignores_additive_background_and_offset() -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[10.0, 1.0], [20.0, 1.0], [30.0, 1.0]],
        labels=["signal", "sigma"],
        units=["V", "V"],
    )
    bindings = [{"channel": 1, "target": 0, "axis": "y", "side": "both"}]
    out = apply_corrections(
        data,
        {"bgInt": 5.0, "yOff": 2.0},
        error_bindings=bindings,
    )
    assert_allclose(out.values[:, 0], [3.0, 13.0, 23.0])
    assert_allclose(out.values[:, 1], [1.0, 1.0, 1.0])


def test_bound_x_and_y_uncertainty_follow_only_their_axis_scale() -> None:
    data = DataStruct.create(
        [1.0, 2.0],
        [[10.0, 0.1, 2.0], [20.0, 0.2, 3.0]],
        labels=["signal", "dx", "dy"],
        units=["V", "s", "V"],
    )
    bindings = [
        {"channel": 1, "target": 0, "axis": "x", "side": "both"},
        {"channel": 2, "target": 0, "axis": "y", "side": "both"},
    ]
    out = apply_corrections(
        data,
        {"xScale": -10.0, "yScale": -2.0},
        error_bindings=bindings,
    )
    assert_allclose(out.time, [-10.0, -20.0])
    assert_allclose(out.values[:, 0], [-20.0, -40.0])
    assert_allclose(out.values[:, 1], [1.0, 2.0])
    assert_allclose(out.values[:, 2], [4.0, 6.0])


def test_bound_y_uncertainty_refuses_the_nonlinear_log_derivative() -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[10.0, 1.0], [20.0, 1.0], [30.0, 1.0]],
        labels=["signal", "sigma"],
        units=["V", "V"],
    )
    with pytest.raises(ValueError, match="cannot propagate bound Y uncertainty"):
        apply_corrections(
            data,
            {"derivativeMode": "dlog/dlog"},
            error_bindings=[
                {"channel": 1, "target": 0, "axis": "y", "side": "both"}
            ],
        )


_SIGMA_BINDING = [{"channel": 1, "target": 0, "axis": "y", "side": "both"}]


def _with_sigma(n: int = 9) -> DataStruct:
    x = np.cumsum(np.linspace(0.5, 1.5, n))
    y = np.sin(x)
    sigma = np.linspace(0.1, 0.3, n)
    return DataStruct.create(
        x, np.column_stack([y, sigma]), labels=["M", "dM"], units=["emu", "emu"]
    )


@pytest.mark.parametrize(
    "params",
    [
        {"smoothEnabled": True, "smoothMethod": "moving", "smoothWindow": 2},
        {"smoothEnabled": True, "smoothMethod": "savitzky-golay", "smoothWindow": 3},
        {"derivativeMode": "dY/dX"},
        {"derivativeMode": "d²Y/dX²"},
        {"derivativeMode": "∫Y dx"},
        {"smoothEnabled": True, "smoothMethod": "gaussian", "smoothWindow": 2,
         "derivativeMode": "dY/dX"},
        {"smoothEnabled": True, "smoothMethod": "moving", "smoothWindow": 2,
         "derivativeMode": "∫Y dx"},
        {"normMethod": "Peak (max=1)", "derivativeMode": "dY/dX"},
    ],
)
def test_bound_y_uncertainty_propagates_through_linear_transforms(params: dict[str, Any]) -> None:
    """Worksheet audit #9: smoothing / derivative / integral used to refuse a
    bound Y error (every QD import has one). The propagated sigma must be the
    exact linear propagation of the transform the VALUES went through -- the
    whole pipeline is linear here, so it is checked against the dense
    Jacobian of ``apply_corrections`` itself (column j = response to e_j)."""
    data = _with_sigma()
    out = apply_corrections(data, params, error_bindings=_SIGMA_BINDING)
    n = data.time.size
    base = np.asarray(data.values)
    # Peak normalization's scale is read from the data; it is held fixed (the
    # pipeline treats it as a constant), so the Jacobian is taken without it
    # and the scale applied after.
    linear = {k: v for k, v in params.items() if k != "normMethod"}

    def signal(values: np.ndarray) -> np.ndarray:
        probe = DataStruct.create(data.time, values, labels=data.labels, units=data.units)
        return np.asarray(apply_corrections(probe, linear).values[:, 0])

    jac = np.empty((n, n))
    for j in range(n):
        bumped = base.copy()
        bumped[j, 0] += 1.0
        jac[:, j] = signal(bumped) - signal(base)
    scale = 1.0 / np.max(np.abs(base[:, 0])) if params.get("normMethod") else 1.0
    expected = np.sqrt((jac**2) @ base[:, 1] ** 2) * scale
    assert_allclose(out.values[:, 1], expected, rtol=1e-9, atol=1e-12)
    assert out.units[1] == out.units[0]  # the error column follows the signal unit


_SMOOTH = {"smoothEnabled": True, "smoothMethod": "moving", "smoothWindow": 2}


_SECOND_STEPS = [{"derivativeMode": "∫Y dx"}, {"derivativeMode": "dY/dX"}, _SMOOTH]


@pytest.mark.parametrize("second", _SECOND_STEPS)
def test_chained_linear_steps_refuse_to_treat_correlated_errors_as_independent(
    second: dict[str, Any],
) -> None:
    """A smoothed column's errors are correlated between neighbours. Feeding
    them to a second linear step as if independent understated an integral's
    sigma (0.30x) and overstated a derivative's (2.33x) -- so the output is
    MARKED and the second step refuses, pointing at the one-pass route."""
    first = apply_corrections(_with_sigma(41), _SMOOTH, error_bindings=_SIGMA_BINDING)
    assert first.metadata["correlated_y_errors"] == ["dM"]
    with pytest.raises(ValueError, match="correlated.*one pass.*drop the uncertainty"):
        apply_corrections(first, second, error_bindings=_SIGMA_BINDING)
    # A scalar step (normalization) is still exact, and keeps the mark.
    scaled = apply_corrections(first, {"normMethod": "Peak (max=1)"}, error_bindings=_SIGMA_BINDING)
    assert scaled.metadata["correlated_y_errors"] == ["dM"]
    with pytest.raises(ValueError, match="correlated"):
        apply_corrections(scaled, second, error_bindings=_SIGMA_BINDING)
    # Dropping the uncertainty is the stated way on, and clears the mark.
    dropped = apply_corrections(
        first, {**second, "dropYUncertainty": True}, error_bindings=_SIGMA_BINDING
    )
    assert "correlated_y_errors" not in dropped.metadata
    assert np.isnan(dropped.values[:, 1]).all()


@pytest.mark.parametrize("deriv", ["∫Y dx", "dY/dX"])
def test_one_pass_chain_matches_monte_carlo_where_two_passes_would_not(deriv: str) -> None:
    """The sanctioned route -- both steps in ONE call, one composed operator --
    against a Monte Carlo of the real pipeline; and the size of the error the
    refused two-pass route would have made (so the refusal is not theoretical)."""
    data = _with_sigma(41)
    params = {**_SMOOTH, "derivativeMode": deriv}
    got = apply_corrections(data, params, error_bindings=_SIGMA_BINDING).values[:, 1]
    rng = np.random.default_rng(3)
    base = np.asarray(data.values)
    draws = []
    for _ in range(4000):
        noisy = base.copy()
        noisy[:, 0] += rng.standard_normal(41) * base[:, 1]
        probe = DataStruct.create(data.time, noisy, labels=data.labels, units=data.units)
        draws.append(apply_corrections(probe, params).values[:, 0])
    mc = np.std(np.stack(draws), axis=0, ddof=1)
    assert_allclose(got[5:-5], mc[5:-5], rtol=0.08)
    # The naive chain: sigma after smoothing, propagated again as independent.
    from quantized.calc.corrections_errors import propagate_linear_errors

    smoothed = np.asarray(apply_corrections(data, _SMOOTH, error_bindings=_SIGMA_BINDING).values)
    naive = smoothed.copy()
    propagate_linear_errors(
        naive, {1: (0, "y", "both")}, [0], time=np.asarray(data.time), smooth_op=None,
        derivative_mode=deriv, integrand=smoothed[:, [0]], labels=list(data.labels),
    )
    ratio = float(np.median(naive[5:-5, 1] / mc[5:-5]))
    assert ratio < 0.7 if deriv == "∫Y dx" else ratio > 1.5


def test_drop_y_uncertainty_blanks_the_bound_error_instead_of_refusing() -> None:
    data = _with_sigma()
    params = {"derivativeMode": "dlog/dlog", "dropYUncertainty": True}
    out = apply_corrections(data, params, error_bindings=_SIGMA_BINDING)
    assert np.isnan(out.values[:, 1]).all()
    assert np.isfinite(out.values[1:, 0]).any()


def test_asymmetric_bound_y_uncertainty_refuses_linear_propagation() -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[10.0, 1.0, 2.0], [20.0, 1.0, 2.0], [30.0, 1.0, 2.0]],
        labels=["signal", "plus", "minus"],
        units=["V", "V", "V"],
    )
    bindings = [
        {"channel": 1, "target": 0, "axis": "y", "side": "+"},
        {"channel": 2, "target": 0, "axis": "y", "side": "-"},
    ]
    with pytest.raises(ValueError, match="asymmetric"):
        apply_corrections(data, {"derivativeMode": "dY/dX"}, error_bindings=bindings)


@pytest.mark.parametrize(
    ("method", "expected_signal", "expected_sigma"),
    [
        ("Range [0,1]", [0.0, 0.5, 1.0], [0.05, 0.05, 0.05]),
        ("Peak (max=1)", [1 / 3, 2 / 3, 1.0], [1 / 30, 1 / 30, 1 / 30]),
        ("Z-score", [-1.0, 0.0, 1.0], [0.1, 0.1, 0.1]),
        ("Area (integral=1)", [0.25, 0.5, 0.75], [0.025, 0.025, 0.025]),
    ],
)
def test_bound_y_uncertainty_follows_normalization_scale(
    method: str, expected_signal: list[float], expected_sigma: list[float]
) -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[10.0, 1.0], [20.0, 1.0], [30.0, 1.0]],
        labels=["signal", "sigma"],
        units=["V", "V"],
    )
    out = apply_corrections(
        data,
        {"normMethod": method},
        error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "+"}],
    )
    assert_allclose(out.values[:, 0], expected_signal)
    assert_allclose(out.values[:, 1], expected_sigma)


def test_signal_channels_limit_signal_only_stages() -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[1.0, 10.0, 100.0], [3.0, 20.0, 200.0], [9.0, 40.0, 300.0]],
        labels=["a", "b", "untouched"],
        units=["V", "A", "K"],
    )
    out = apply_corrections(
        data,
        {"normMethod": "Peak (max=1)", "signalChannels": [1]},
    )
    assert_allclose(out.values[:, 0], data.values[:, 0])
    assert_allclose(out.values[:, 1], [0.25, 0.5, 1.0])
    assert_allclose(out.values[:, 2], data.values[:, 2])
    assert out.units == ("V", "", "K")


@pytest.mark.parametrize("channels", [[-1], [2], [99], [True], [0.5], "0"])
def test_signal_channels_reject_non_measured_channels(channels: object) -> None:
    data = DataStruct.create(
        [1.0, 2.0],
        [[10.0, 1.0, 0.0], [20.0, 2.0, 1.0]],
        labels=["signal", "sigma", "group"],
        units=["V", "V", ""],
        cat_levels={2: ("a", "b")},
    )
    with pytest.raises(ValueError, match="signalChannels|signal channel"):
        apply_corrections(
            data,
            {"normMethod": "Peak (max=1)", "signalChannels": channels},
            error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "both"}],
        )


def test_unselected_bound_error_does_not_block_selected_derivative() -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[1.0, 10.0, 1.0], [4.0, 20.0, 1.0], [9.0, 30.0, 1.0]],
        labels=["selected", "bound", "sigma"],
        units=["V", "A", "A"],
        metadata={"xUnit": "s"},
    )
    out = apply_corrections(
        data,
        {"derivativeMode": "dY/dX", "signalChannels": [0]},
        error_bindings=[{"channel": 2, "target": 1, "axis": "y", "side": "both"}],
    )
    assert_allclose(out.values[:, 0], [3.0, 4.0, 5.0])
    assert_allclose(out.values[:, 1:], data.values[:, 1:])
    assert out.units == ("V/s", "A", "A")


@pytest.mark.parametrize(
    ("params", "expected_unit"),
    [
        ({"derivativeMode": "dY/dX"}, "V/s"),
        ({"derivativeMode": "d²Y/dX²"}, "V/s^2"),
        ({"derivativeMode": "∫Y dx"}, "V*s"),
        ({"derivativeMode": "dlog/dlog"}, ""),
        ({"normMethod": "Peak (max=1)"}, ""),
        ({"normMethod": "Area (integral=1)"}, "1/s"),
    ],
)
def test_signal_transform_updates_units(
    params: dict[str, Any], expected_unit: str
) -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [1.0, 4.0, 9.0],
        labels=["signal"],
        units=["V"],
        metadata={"xUnit": "s"},
    )
    out = apply_corrections(data, params)
    assert out.units == (expected_unit,)


def test_area_normalization_rejects_zero_or_non_finite_integral() -> None:
    for values in ([0.0, 0.0, 0.0], [1.0, np.nan, 2.0]):
        data = DataStruct.create(
            [1.0, 2.0, 3.0], values, labels=["signal"], units=["V"]
        )
        with pytest.raises(ValueError, match="integral is zero or non-finite"):
            apply_corrections(data, {"normMethod": "Area (integral=1)"})



def test_area_normalization_is_positive_when_x_runs_downhill() -> None:
    """A scan stored high-to-low (2-theta, wavelength) used to come back sign-flipped: the
    trapezoid over a falling X is negative, and the area is what the user means."""
    x = np.array([3.0, 2.0, 1.0, 0.0])
    y = np.array([[1.0], [2.0], [3.0], [4.0]])
    up = apply_corrections(
        DataStruct.create(x[::-1], y[::-1], labels=["s"], units=["V"]),
        {"normMethod": "Area (integral=1)"},
    )
    down = apply_corrections(
        DataStruct.create(x, y, labels=["s"], units=["V"]), {"normMethod": "Area (integral=1)"}
    )
    assert np.all(np.asarray(down.values) > 0)
    np.testing.assert_allclose(np.asarray(down.values)[::-1], np.asarray(up.values))


@pytest.mark.parametrize(
    ("x_unit", "y_unit", "order", "expected"),
    [
        ("cm^-1", "", 1, "cm"),
        ("cm⁻¹", "V", 1, "V*cm"),
        ("cm^-1", "V", 2, "V/(cm^-1)^2"),
    ],
)
def test_derivative_units_handle_reciprocal_x_units(
    x_unit: str, y_unit: str, order: int, expected: str
) -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [1.0, 4.0, 9.0],
        labels=["signal"],
        units=[y_unit],
        metadata={"xUnit": x_unit},
    )
    mode = "dY/dX" if order == 1 else "d²Y/dX²"
    assert apply_corrections(data, {"derivativeMode": mode}).units == (expected,)


def test_normalization_updates_bound_error_unit() -> None:
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[10.0, 1.0], [20.0, 1.0], [30.0, 1.0]],
        labels=["signal", "sigma"],
        units=["V", "V"],
    )
    out = apply_corrections(
        data,
        {"normMethod": "Peak (max=1)", "signalChannels": [0]},
        error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "both"}],
    )
    assert out.units == ("", "")


def test_savgol_legacy_alias_matches_canonical_name() -> None:
    data = DataStruct.create(
        np.arange(9.0), np.arange(9.0) ** 2, labels=["signal"], units=["V"]
    )
    legacy = apply_corrections(
        data,
        {"smoothEnabled": True, "smoothMethod": "savgol", "smoothWindow": 2},
    )
    canonical = apply_corrections(
        data,
        {
            "smoothEnabled": True,
            "smoothMethod": "savitzky-golay",
            "smoothWindow": 2,
        },
    )
    assert_allclose(legacy.values, canonical.values)


@pytest.mark.parametrize(
    ("params", "factor"),
    [
        ({"isNeutron": True, "yOff": -3.0}, 3.0),
        ({"isMag": True, "momentColumns": "all", "momentUnit": "emu/g", "sampleMass": 2.0}, 0.5),
        ({"isMag": True, "momentColumns": "all", "momentUnit": "emu/cm³", "sampleVolume": 4.0}, 0.25),
        ({"isMag": True, "momentColumns": "all", "momentUnit": "A·m²"}, 1e-3),
    ],
)
def test_bound_y_uncertainty_follows_domain_scale(
    params: dict[str, Any], factor: float
) -> None:
    data = DataStruct.create(
        [1.0, 2.0], [[10.0, 2.0], [20.0, 3.0]], labels=["signal", "sigma"]
    )
    out = apply_corrections(
        data,
        params,
        error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "-"}],
    )
    assert_allclose(np.abs(out.values[:, 0]), np.array([10.0, 20.0]) * factor)
    assert_allclose(out.values[:, 1], np.array([2.0, 3.0]) * factor)


def test_bound_uncertainty_follows_footprint_and_field_unit_scales() -> None:
    data = DataStruct.create(
        [0.1, 0.2],
        [[10.0, 1.0, 2.0], [20.0, 1.0, 3.0]],
        labels=["signal", "dx", "dy"],
    )
    bindings = [
        {"channel": 1, "target": -1, "axis": "x", "side": "both"},
        {"channel": 2, "target": 0, "axis": "y", "side": "both"},
    ]
    out = apply_corrections(
        data,
        {
            "footprintW": 1.0,
            "footprintL": 100.0,
            "isMag": True,
            "fieldUnit": "T",
        },
        error_bindings=bindings,
    )
    assert_allclose(out.time, [1e-5, 2e-5])
    assert_allclose(out.values[:, 1], [1e-4, 1e-4])
    assert_allclose(out.values[:, 2] / np.abs(out.values[:, 0]), [0.2, 0.15])


def test_corrections_trim_and_offset() -> None:
    x = np.linspace(0.0, 10.0, 11)
    y = np.arange(11.0)
    ds = DataStruct.create(x, y)
    out = apply_corrections(ds, {"xTrimMin": 2.0, "xTrimMax": 8.0, "xOff": 1.0})
    # trim keeps x in [2,8] (7 points), then x -= 1
    assert out.time[0] == pytest.approx(1.0)
    assert out.time[-1] == pytest.approx(7.0)
    assert out.n_points == 7


def test_corrections_neutron_scales_r() -> None:
    x = np.linspace(0.01, 0.2, 20)
    r = np.linspace(1.0, 0.01, 20)
    ds = DataStruct.create(x, r, labels=["R"], units=[""])
    out = apply_corrections(ds, {"isNeutron": True, "yOff": 2.0})
    assert_allclose(out.values[:, 0], r * 2.0)  # R-scale, not BG subtraction


def test_corrections_identity() -> None:
    x = np.linspace(0.0, 5.0, 50)
    y = np.sin(x)
    ds = DataStruct.create(x, y)
    out = apply_corrections(ds, {})  # all defaults -> no-op (bgSlope/bgInt/yOff = 0)
    assert_allclose(out.values[:, 0], y, atol=1e-12)


def test_reference_value_normalization_scales_signal_and_bound_uncertainty() -> None:
    x = np.arange(4.0)
    y = np.array([2.0, 4.0, 6.0, 8.0])
    dy = np.full(4, 0.5)
    data = DataStruct.create(x, np.column_stack([y, dy]), labels=["Y", "dY"], units=["V", "V"])
    out = apply_corrections(
        data,
        {"normMethod": "Reference", "normReferenceValue": 2.0, "signalChannels": [0]},
        error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "both"}],
    )
    assert_allclose(out.values[:, 0], y / 2.0)
    assert_allclose(out.values[:, 1], dy / 2.0)
    assert out.units == ("", "")


def test_reference_range_normalization_is_per_channel() -> None:
    x = np.arange(5.0)
    values = np.column_stack([np.array([2, 4, 6, 8, 10.0]), np.array([10, 20, 30, 40, 50.0])])
    data = DataStruct.create(x, values, labels=["A", "B"], units=["V", "A"])
    out = apply_corrections(
        data,
        {"normMethod": "Reference", "normReferenceMin": 1.0, "normReferenceMax": 3.0},
    )
    assert_allclose(out.values[:, 0], values[:, 0] / 6.0)
    assert_allclose(out.values[:, 1], values[:, 1] / 30.0)
    assert out.units == ("", "")


@pytest.mark.parametrize(
    "params",
    [
        {"normMethod": "Reference", "normReferenceValue": 0.0},
        {"normMethod": "Reference", "normReferenceMin": 4.0, "normReferenceMax": 1.0},
        {"normMethod": "Reference", "normReferenceMin": 8.0, "normReferenceMax": 9.0},
    ],
)
def test_reference_normalization_rejects_invalid_reference(params) -> None:
    data = DataStruct.create(np.arange(5.0), np.arange(1.0, 6.0))
    with pytest.raises(ValueError, match="reference"):
        apply_corrections(data, params)


@pytest.mark.parametrize("order", [0, 1, 2, 3])
def test_detrend_removes_polynomial_trend(order: int) -> None:
    x = np.linspace(-2.0, 2.0, 31)
    y = sum((power + 1.0) * x**power for power in range(order + 1))
    data = DataStruct.create(x, y, labels=["Y"], units=["V"])
    out = apply_corrections(data, {"detrendOrder": order, "signalChannels": [0]})
    assert_allclose(out.values[:, 0], 0.0, atol=1e-10)
    assert out.units == ("V",)


def test_detrend_refuses_bound_uncertainty() -> None:
    x = np.arange(5.0)
    data = DataStruct.create(x, np.column_stack([x, np.ones(5)]), labels=["Y", "dY"])
    with pytest.raises(ValueError, match="detrending data with bound Y uncertainty"):
        apply_corrections(
            data,
            {"detrendOrder": 1, "signalChannels": [0]},
            error_bindings=[{"channel": 1, "target": 0, "axis": "y", "side": "both"}],
        )


def test_savgol_polynomial_order_is_forwarded() -> None:
    x = np.linspace(-2.0, 2.0, 21)
    y = x**4 + 0.1 * x
    data = DataStruct.create(x, y)
    quadratic = apply_corrections(
        data,
        {
            "smoothEnabled": True,
            "smoothMethod": "savitzky-golay",
            "smoothWindow": 3,
            "smoothPolyOrder": 2,
        },
    )
    quartic = apply_corrections(
        data,
        {
            "smoothEnabled": True,
            "smoothMethod": "savitzky-golay",
            "smoothWindow": 3,
            "smoothPolyOrder": 4,
        },
    )
    assert not np.allclose(quadratic.values, quartic.values)
    assert_allclose(quartic.values[:, 0], y, atol=1e-10)


# --- MAIN_PLAN #37: arbitrary non-destructive X/Y rescaling -----------------


def test_rescale_absent_is_identity() -> None:
    x = np.linspace(1.0, 5.0, 20)
    y = np.cos(x)
    ds = DataStruct.create(x, y)
    out = apply_corrections(ds, {})
    assert_allclose(out.time, x)
    assert_allclose(out.values[:, 0], y, atol=1e-12)


def test_rescale_unity_is_identity() -> None:
    """An explicit 1.0 must be a true no-op, not a float round-trip."""
    x = np.linspace(1.0, 5.0, 20)
    y = np.cos(x)
    ds = DataStruct.create(x, y)
    out = apply_corrections(ds, {"xScale": 1.0, "yScale": 1.0})
    assert_allclose(out.time, x, atol=0)
    assert_allclose(out.values[:, 0], y, atol=0)


def test_rescale_multiplies_x_and_y() -> None:
    x = np.linspace(1.0, 5.0, 20)
    y = np.linspace(2.0, 9.0, 20)
    ds = DataStruct.create(x, y)
    out = apply_corrections(ds, {"xScale": 0.1, "yScale": 1000.0})
    assert_allclose(out.time, x * 0.1)
    assert_allclose(out.values[:, 0], y * 1000.0)


def test_rescale_division_is_the_reciprocal_multiplier() -> None:
    """The UI stores 1/v for a division; verify that is exactly a divide."""
    x = np.linspace(1.0, 5.0, 10)
    ds = DataStruct.create(x, x * 3.0)
    out = apply_corrections(ds, {"yScale": 1.0 / 3.0})
    assert_allclose(out.values[:, 0], x, atol=1e-12)


def test_rescale_scales_every_channel_so_error_bars_stay_consistent() -> None:
    """A y-channel and its paired error channel must scale together."""
    x = np.linspace(0.0, 1.0, 8)
    y = np.linspace(1.0, 8.0, 8)
    err = np.full(8, 0.5)
    ds = DataStruct.create(x, np.column_stack([y, err]), labels=["M", "dM"], units=["", ""])
    out = apply_corrections(ds, {"yScale": 4.0})
    assert_allclose(out.values[:, 0], y * 4.0)
    assert_allclose(out.values[:, 1], err * 4.0)
    # The ratio is what error bars are drawn from — it must be invariant.
    assert_allclose(out.values[:, 1] / out.values[:, 0], err / y)


def test_rescale_runs_before_trim_so_bounds_are_in_displayed_units() -> None:
    """Trim bounds are picked off the PLOT, so they must mean scaled units."""
    x = np.linspace(0.0, 100.0, 101)  # scaled by 0.1 -> 0..10
    ds = DataStruct.create(x, x)
    out = apply_corrections(ds, {"xScale": 0.1, "xTrimMin": 2.0, "xTrimMax": 4.0})
    assert out.time.min() == pytest.approx(2.0)
    assert out.time.max() == pytest.approx(4.0)
    assert out.n_points == 21  # x = 20..40 step 1 -> 2.0..4.0 step 0.1


def test_rescale_runs_before_x_offset() -> None:
    x = np.linspace(0.0, 10.0, 11)
    ds = DataStruct.create(x, x)
    out = apply_corrections(ds, {"xScale": 2.0, "xOff": 5.0})
    assert_allclose(out.time, x * 2.0 - 5.0)  # scale, THEN subtract the offset


def test_rescale_derivative_uses_both_factors() -> None:
    """The ordering guard: d(y*sy)/d(x*sx) = (sy/sx) dy/dx.

    Scaling AFTER the derivative would multiply by sy alone and silently give
    an answer wrong by a factor of sx. This test is the reason step 0 exists.
    """
    x = np.linspace(0.0, 10.0, 201)
    y = 3.0 * x  # dy/dx = 3
    ds = DataStruct.create(x, y)
    sx, sy = 2.0, 5.0
    out = apply_corrections(ds, {"xScale": sx, "yScale": sy, "derivativeMode": "dY/dX"})
    expected = 3.0 * sy / sx
    assert_allclose(out.values[:, 0], np.full_like(out.values[:, 0], expected), rtol=1e-9)


def test_rescale_is_invisible_to_range_normalization() -> None:
    """Range/peak/z-score normalize the factor away — no interaction."""
    x = np.linspace(0.0, 1.0, 25)
    y = np.sin(x * 3.0) + 2.0
    ds = DataStruct.create(x, y)
    plain = apply_corrections(ds, {"normMethod": "Range [0,1]"})
    scaled = apply_corrections(ds, {"yScale": 250.0, "normMethod": "Range [0,1]"})
    assert_allclose(scaled.values[:, 0], plain.values[:, 0], atol=1e-12)


@pytest.mark.parametrize("bad", [0.0, float("inf"), float("-inf"), float("nan")])
def test_rescale_rejects_zero_and_non_finite(bad: float) -> None:
    ds = DataStruct.create(np.linspace(0.0, 1.0, 5), np.ones(5))
    for key in ("xScale", "yScale"):
        with pytest.raises(ValueError):
            apply_corrections(ds, {key: bad})


def test_rescale_rejects_non_numeric() -> None:
    ds = DataStruct.create(np.linspace(0.0, 1.0, 5), np.ones(5))
    with pytest.raises(ValueError):
        apply_corrections(ds, {"xScale": "abc"})


def test_rescale_error_message_is_ascii() -> None:
    """Non-ASCII in an error string crashes Windows cp1252 log handlers."""
    ds = DataStruct.create(np.linspace(0.0, 1.0, 5), np.ones(5))
    with pytest.raises(ValueError) as exc:
        apply_corrections(ds, {"yScale": 0.0})
    str(exc.value).encode("ascii")  # raises UnicodeEncodeError if it regressed


def test_rescale_negative_factor_flips_sign() -> None:
    """A negative factor is legitimate (inverting a signal), so it is allowed.

    The log-axis consequence is handled upstream, not here: the frontend's
    existing ``log && v <= 0`` extent guard already drops non-positive values
    from a log scale, so a sign-flipped series degrades the same way any other
    non-positive data does. Nothing about rescaling needs its own log rule.
    """
    x = np.linspace(1.0, 5.0, 10)
    y = np.linspace(2.0, 20.0, 10)
    ds = DataStruct.create(x, y)
    out = apply_corrections(ds, {"yScale": -1.0})
    assert_allclose(out.values[:, 0], -y)


def test_rescale_composes_with_offset_and_trim_in_scaled_units() -> None:
    """End-to-end ordering check across three interacting corrections."""
    x = np.linspace(0.0, 100.0, 101)
    ds = DataStruct.create(x, np.ones_like(x))
    out = apply_corrections(
        ds, {"xScale": 0.1, "xTrimMin": 2.0, "xTrimMax": 4.0, "xOff": 2.0}
    )
    # scale -> 0..10, trim -> 2..4, then subtract the offset -> 0..2.
    assert out.time[0] == pytest.approx(0.0)
    assert out.time[-1] == pytest.approx(2.0)


def _mixed_categorical() -> DataStruct:
    return DataStruct.create(
        [1.0, 2.0, 3.0],
        [[10.0, 0.0], [20.0, 1.0], [30.0, 0.0]],
        labels=["Y", "Phase"],
        units=["V", ""],
        metadata={"operator": "Ada"},
        cat_levels={1: ("alpha", "beta")},
        level_order={0: (30, 20, 10), 1: (1, 0)},
    )


def test_corrections_keeps_cat_levels_when_the_codes_did_not_move():
    data = _mixed_categorical()

    out = apply_corrections(data, {})

    assert out.cat_levels == {1: ("alpha", "beta")}
    np.testing.assert_array_equal(out.values, data.values)  # nothing moved


def test_corrections_keeps_cat_levels_through_a_pure_row_trim():
    """A trim SELECTS rows; it never touches a value, so every surviving code
    still indexes the table. The categorical mask follows the same row selection
    as numeric data while all later y transforms skip those codes."""
    data = DataStruct.create(
        [0.0, 1.0, 2.0, 3.0],
        [[1.0, 0.0], [2.0, 1.0], [3.0, 0.0], [4.0, 1.0]],
        labels=["Y", "Phase"],
        units=["", ""],
        cat_levels={1: ("alpha", "beta")},
    )

    out = apply_corrections(data, {"xTrimMin": 1.0, "xTrimMax": 2.0})

    assert out.values.shape[0] == 2, "the trim really did drop rows"
    assert out.cat_levels == {1: ("alpha", "beta")}
    np.testing.assert_array_equal(out.values[:, 1], [1.0, 0.0])


def test_footprint_skips_both_categorical_and_dq_channels():
    data = DataStruct.create(
        [0.5, 1.0],
        [[1.0, 0.0, 0.1], [2.0, 1.0, 0.2]],
        labels=["R", "Phase", "dq"],
        units=["", "", ""],
        cat_levels={1: ("alpha", "beta")},
    )

    out = apply_corrections(
        data, {"footprintW": 10.0, "footprintL": 20.0, "footprintTwoTheta": True}
    )

    assert not np.array_equal(out.values[:, 0], data.values[:, 0]), "ch0 really moved"
    np.testing.assert_array_equal(out.values[:, 1], data.values[:, 1])
    np.testing.assert_array_equal(out.values[:, 2], data.values[:, 2])
    assert out.cat_levels == {1: ("alpha", "beta")}


def test_corrections_keeps_cat_levels_for_an_x_only_shift():
    """An x offset moves the GRID, never a value, so every code still indexes the
    table. Third of the three real preservation cases, alongside the identity and
    the trim."""
    data = DataStruct.create(
        [0.0, 1.0],
        [[1.0, 0.0], [2.0, 1.0]],
        labels=["Y", "Phase"],
        units=["", ""],
        cat_levels={1: ("alpha", "beta")},
    )

    out = apply_corrections(data, {"xOff": 2.0})

    np.testing.assert_array_equal(out.time, [-2.0, -1.0])  # xOff SUBTRACTS, measured
    assert out.cat_levels == {1: ("alpha", "beta")}


def test_corrections_y_offset_changes_numeric_values_not_categorical_codes():
    data = _mixed_categorical()

    out = apply_corrections(data, {"yOff": 5.0})

    np.testing.assert_array_equal(out.values[:, 0], [5.0, 15.0, 25.0])
    np.testing.assert_array_equal(out.values[:, 1], data.values[:, 1])
    assert out.cat_levels == data.cat_levels


@pytest.mark.parametrize(
    "params",
    [
        pytest.param({"derivativeMode": "dY/dX"}, id="derivative"),
        pytest.param({"derivativeMode": "d²Y/dX²"}, id="second-derivative"),
        pytest.param({"derivativeMode": "∫Y dx"}, id="integral"),
        pytest.param({"derivativeMode": "dlog/dlog"}, id="log-derivative"),
        pytest.param(
            {"smoothEnabled": True, "smoothMethod": "moving", "smoothWindow": 3},
            id="smooth",
        ),
        pytest.param({"normMethod": "Range [0,1]"}, id="norm-range"),
        pytest.param({"normMethod": "Peak (max=1)"}, id="norm-peak"),
        pytest.param({"normMethod": "Z-score"}, id="norm-zscore"),
        pytest.param({"normMethod": "Area (integral=1)"}, id="norm-area"),
        pytest.param({"yScale": 1000.0}, id="y-scale"),
        pytest.param({"yOff": 5.0}, id="y-offset"),
        pytest.param({"bgSlope": 1.0, "bgInt": 2.0}, id="linear-background"),
        pytest.param({"bgPoly": [1.0, 0.0, 1.0]}, id="polynomial-background"),
        pytest.param(
            {"bgAnchors": [[1.0, 1.0], [3.0, 2.0]], "bgAnchorMethod": "linear"},
            id="anchor-background",
        ),
        pytest.param({"isNeutron": True, "yOff": 2.0}, id="neutron-scale"),
        pytest.param(
            {"isMag": True, "momentColumns": "all", "momentUnit": "emu/g", "sampleMass": 2.0}, id="mass-normalize"
        ),
        pytest.param(
            {"isMag": True, "momentColumns": "all", "momentUnit": "emu/cm³", "sampleVolume": 2.0},
            id="volume-normalize",
        ),
        pytest.param({"isMag": True, "momentColumns": "all", "momentUnit": "A·m²"}, id="unit-convert"),
        pytest.param(
            {"footprintW": 10.0, "footprintL": 20.0, "footprintTwoTheta": True},
            id="footprint",
        ),
    ],
)
def test_every_y_transform_skips_categorical_channels(params):
    """BUG-005 regression matrix: every pipeline leg must respect the mask."""
    data = _mixed_categorical()

    out = apply_corrections(data, params)

    assert not np.array_equal(out.values[:, 0], data.values[:, 0]), params
    np.testing.assert_array_equal(out.values[:, 1], data.values[:, 1])
    assert out.cat_levels == {1: ("alpha", "beta")}
    assert out.level_order == {1: (1, 0)}
    assert level_of(out, 1, 0.0) == "alpha"
    assert out.metadata["operator"] == "Ada"


def test_corrections_preserves_category_contract_when_a_trim_keeps_no_rows():
    data = DataStruct.create(
        [0.0, 1.0],
        [[1.0, 0.0], [2.0, 1.0]],
        labels=["Y", "Phase"],
        units=["", ""],
        cat_levels={1: ("a", "b")},
    )

    out = apply_corrections(data, {"xTrimMin": 99.0})

    assert out.values.shape[0] == 0
    assert out.cat_levels == {1: ("a", "b")}


def test_corrections_carries_level_order_with_the_table_it_belongs_to():
    """Review MEDIUM 3: `level_order` names level CODES, so its validity
    condition is IDENTICAL to `cat_levels`'. Keeping one without the other left a
    new incoherent state — an identity correction returned the labels but
    silently reset the user's chosen ORDER, which `calc/plotting.py`'s
    `_ordered_levels` reads to keep the screen and an exported PDF agreeing about
    series colours, legend order and z-order."""
    data = DataStruct.create(
        [0.0, 1.0],
        [[1.0, 0.0], [2.0, 1.0]],
        labels=["Y", "Phase"],
        units=["", ""],
        cat_levels={1: ("a", "b")},
        level_order={1: (1, 0)},
    )

    kept = apply_corrections(data, {})
    assert kept.cat_levels == {1: ("a", "b")}
    assert kept.level_order == {1: (1, 0)}

    # A y correction changes only numeric channels; the categorical table and
    # its display order remain attached to the untouched codes.
    moved = apply_corrections(data, {"yOff": 5.0})
    assert moved.cat_levels == {1: ("a", "b")}
    assert moved.level_order == {1: (1, 0)}
    np.testing.assert_array_equal(moved.values[:, 1], data.values[:, 1])


def test_reference_background_subtracts_only_numeric_channels():
    data = _mixed_categorical()
    bg = DataStruct.create([1.0, 2.0, 3.0], [[1.0], [2.0], [3.0]])

    out = apply_corrections(data, {}, bg_dataset=bg)

    np.testing.assert_array_equal(out.values[:, 0], [9.0, 18.0, 27.0])
    np.testing.assert_array_equal(out.values[:, 1], data.values[:, 1])
    assert out.cat_levels == data.cat_levels


def test_all_categorical_dataset_is_a_safe_pass_through_for_y_corrections():
    data = DataStruct.create(
        [1.0, 2.0, 3.0],
        [[0.0], [1.0], [0.0]],
        labels=["Phase"],
        cat_levels={0: ("alpha", "beta")},
    )

    out = apply_corrections(
        data,
        {
            "yScale": 1000.0,
            "yOff": 5.0,
            "smoothEnabled": True,
            "smoothMethod": "moving",
            "smoothWindow": 3,
            "normMethod": "Z-score",
            "derivativeMode": "dY/dX",
        },
    )

    np.testing.assert_array_equal(out.values, data.values)
    assert out.cat_levels == data.cat_levels


def test_corrections_drops_a_minus_one_level_order_when_x_moves():
    """`-1` is the x column and has no `cat_levels` entry to key off, so it
    survives only while the x values themselves do. An x offset moves them."""
    data = DataStruct.create(
        [0.0, 1.0],
        [[1.0, 0.0], [2.0, 1.0]],
        labels=["Y", "Phase"],
        units=["", ""],
        level_order={-1: (1, 0)},
    )

    assert apply_corrections(data, {}).level_order == {-1: (1, 0)}
    assert apply_corrections(data, {"xOff": 2.0}).level_order is None


@pytest.mark.parametrize("side", ["both", "+", "-"])
def test_field_unit_conversion_relabels_x_bound_errors(side: str) -> None:
    data = DataStruct(
        time=np.array([1000.0, 2000.0]),
        values=np.array([[1.0, 5.0, 0.1], [2.0, 5.0, 0.1]]),
        labels=("M", "dH", "dM"),
        units=("emu", "Oe", "emu"),
        metadata={},
    )
    out = apply_corrections(
        data,
        {"isMag": True, "fieldUnit": "T"},
        error_bindings=[
            {"channel": 1, "target": -1, "axis": "x", "side": side},
            {"channel": 2, "target": 0, "axis": "y", "side": "both"},
        ],
    )
    np.testing.assert_allclose(out.values[:, 1], 0.0005)
    assert out.units == ("emu", "T", "emu")

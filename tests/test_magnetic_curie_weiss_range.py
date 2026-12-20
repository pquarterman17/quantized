"""Default Curie-Weiss range: the linear high-T part of 1/chi. Synthetic data with known truth."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.magnetic import curie_weiss_fit

C_TRUE, THETA_TRUE = 0.5, -30.0


def _chi(t: np.ndarray) -> np.ndarray:
    return np.asarray(C_TRUE / (t - THETA_TRUE), dtype=float)


def test_default_range_is_the_paramagnetic_part_not_the_last_few_points() -> None:
    t = np.linspace(2.0, 300.0, 150)
    chi = _chi(t)
    # An ordering below 40 K: chi drops away from Curie-Weiss there.
    chi = np.where(t < 40, chi * (0.4 + 0.6 * (t / 40) ** 2), chi)
    rng = np.random.default_rng(3)
    chi = chi * (1 + rng.normal(0, 1e-4, t.size))
    out = curie_weiss_fit(t.tolist(), chi.tolist())
    assert out["range_source"] == "auto"
    assert out["fit_range_used"][1] == pytest.approx(300.0, abs=1.0)
    assert out["fit_range_used"][0] >= 36.0  # the bent part is left out
    assert out["n_fit"] > 100  # not the last two or three points
    assert out["C"] == pytest.approx(C_TRUE, rel=0.01)
    assert out["theta_cw"] == pytest.approx(THETA_TRUE, abs=1.5)


def test_explicit_range_is_honoured_and_reported() -> None:
    t = np.linspace(2.0, 300.0, 150)
    out = curie_weiss_fit(t.tolist(), _chi(t).tolist(), fit_range=(100.0, 300.0))
    assert out["range_source"] == "given"
    assert out["fit_range_used"][0] >= 100.0
    assert out["theta_cw"] == pytest.approx(THETA_TRUE, abs=1e-6)


def test_a_falling_one_over_chi_is_not_curie_weiss() -> None:
    t = np.linspace(2.0, 300.0, 60)
    chi = 1.0 / (50.0 - 0.1 * t)  # 1/chi decreases with T: C < 0
    with pytest.raises(ValueError, match="not Curie-Weiss"):
        curie_weiss_fit(t.tolist(), chi.tolist(), fit_range=(2.0, 300.0))


def test_data_fit_says_when_the_range_reaches_into_the_ordered_region() -> None:
    from quantized.calc.magnetic_curie_weiss_data import curie_weiss_data_fit

    t = np.linspace(2.0, 300.0, 150)
    chi = _chi(t)
    chi = np.where(t < 40, chi * (0.4 + 0.6 * (t / 40) ** 2), chi)
    wide = curie_weiss_data_fit(
        t.tolist(), chi.tolist(), response_basis="molar_susceptibility", fit_range=(2.0, 300.0)
    )
    assert wide["linear_from_k"] >= 36.0
    assert "not Curie-Weiss values" in wide["range_note"]
    good = curie_weiss_data_fit(
        t.tolist(), chi.tolist(), response_basis="molar_susceptibility", fit_range=(wide["linear_from_k"], 300.0)  # noqa: E501
    )
    assert good["range_note"] == ""
    short = curie_weiss_data_fit(
        t.tolist(), chi.tolist(), response_basis="molar_susceptibility", fit_range=(200.0, 300.0)
    )
    assert "more points could be used" in short["range_note"]

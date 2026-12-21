"""Small-angle scattering: Guinier, power law, derived plots, form factors, routes.

Every expected value comes from a closed form or an independent calculation
written here (numpy polyfit, scipy quad), never from the code under test.
"""

from __future__ import annotations

import math

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy import integrate

from quantized.app import app
from quantized.calc.fit_models import FIT_MODELS, evaluate
from quantized.calc.fit_scan import default_candidates
from quantized.calc.sans_form_factors import cylinder_intensity, shell_intensity, sphere_intensity
from quantized.calc.sans_guinier import guinier_fit
from quantized.calc.sans_powerlaw import power_law_fit
from quantized.calc.sans_transforms import transform

client = TestClient(app)
Q = np.geomspace(0.0005, 0.4, 120)


def _sphere_data(
    r: float = 50.0, bg: float = 0.0, noise: float = 0.0, seed: int = 0
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    clean = sphere_intensity(Q, 0.01, r, 3.0, 0.0, bg)
    sig = np.maximum(noise, 1e-3) * clean
    rng = np.random.default_rng(seed)
    return Q, clean + (rng.normal(0, sig) if noise else 0.0), sig


def test_guinier_sphere_gives_analytic_rg_from_noise_free_data() -> None:
    q, i, s = _sphere_data(50.0)
    r = guinier_fit(q, i, s, "sphere", q_max=0.5 / (math.sqrt(0.6) * 50.0))  # Q*Rg <= 0.5
    assert r["size"] == pytest.approx(
        math.sqrt(0.6) * 50.0, rel=5e-3
    )  # the Guinier law itself is approximate (x^4 term)
    assert r["qsize_max"] <= 0.55
    assert not r["over_limit"]


def test_guinier_matches_an_independent_weighted_line() -> None:
    q, i, s = _sphere_data(40.0, noise=0.05, seed=3)
    r = guinier_fit(q, i, s, "sphere", q_min=0.001, q_max=0.03)
    k = (q >= 0.001) & (q <= 0.03) & (i > 0)
    slope, icpt = np.polyfit(q[k] ** 2, np.log(i[k]), 1, w=i[k] / s[k])
    assert r["slope"] == pytest.approx(slope, rel=1e-9)
    assert r["i0"] == pytest.approx(math.exp(icpt), rel=1e-9)
    assert r["size"] == pytest.approx(math.sqrt(-3 * slope), rel=1e-9)


def test_guinier_rod_and_disc_recover_their_sizes() -> None:
    q = np.linspace(0.002, 0.05, 40)
    rc, rt = 12.0, 7.0
    rod = np.exp(-((q * rc) ** 2) / 2) / q
    disc = np.exp(-((q * rt) ** 2)) / q**2
    assert guinier_fit(q, rod, None, "rod")["size"] == pytest.approx(rc, rel=1e-9)
    d = guinier_fit(q, disc, None, "disc")
    assert d["size"] == pytest.approx(rt, rel=1e-9)
    assert d["thickness"] == pytest.approx(rt * math.sqrt(12), rel=1e-9)


def test_guinier_warns_over_the_q_size_limit() -> None:
    q, i, s = _sphere_data(50.0)
    r = guinier_fit(q, i, s, "sphere", q_max=0.12)  # Q*Rg = 4.6
    assert r["over_limit"]
    assert any("usual limit" in w for w in r["warnings"])


def test_guinier_flags_a_low_q_upturn() -> None:
    q = np.geomspace(0.001, 0.04, 60)
    i = 100.0 * np.exp(-((q * 30.0) ** 2) / 3) + 4000.0 * q**-3 * 1e-6 * (q < 0.004) * 1e3
    r = guinier_fit(q, i, 0.01 * i, "sphere", q_max=0.04)
    assert r["upturn"]
    assert any("upturn" in w for w in r["warnings"])


def test_guinier_auto_skips_the_upturn_and_stays_under_the_limit() -> None:
    q = np.geomspace(0.001, 0.2, 140)
    clean = sphere_intensity(q, 0.01, 40.0, 3.0, 0.0, 0.0)
    i = clean * (1 + 2.0 * np.exp(-((q / 0.0012) ** 2)))  # an upturn at the lowest Q
    r = guinier_fit(q, i, 0.01 * i, "sphere", auto=True)
    assert r["qsize_max"] <= 1.3
    assert r["size"] == pytest.approx(math.sqrt(0.6) * 40.0, rel=0.03)


def test_guinier_refuses_a_curve_with_no_decay() -> None:
    q = np.linspace(0.01, 0.1, 20)
    with pytest.raises(ValueError, match="no stretch|usable"):
        guinier_fit(q, 1e3 + 5.0 * q, None, "sphere", auto=True)


def test_guinier_drops_nonpositive_points() -> None:
    q, i, s = _sphere_data(30.0)
    i = i.copy()
    i[3] = -1.0
    r = guinier_fit(q, i, s, "sphere", q_max=0.03)
    assert 3 not in r["used_indices"]


def test_power_law_recovers_exponent_and_background() -> None:
    q = np.geomspace(0.01, 0.3, 80)
    i = 2e-4 * q**-3.2 + 0.05
    r = power_law_fit(q, i, 0.01 * i)
    assert r["exponent"] == pytest.approx(3.2, abs=1e-4)
    assert r["constant"] == pytest.approx(2e-4, rel=1e-3)
    assert r["background"] == pytest.approx(0.05, abs=1e-5)


def test_power_law_without_background_equals_a_log_log_line() -> None:
    q = np.geomspace(0.01, 0.3, 50)
    rng = np.random.default_rng(1)
    i = 3e-3 * q**-2.5 * np.exp(rng.normal(0, 0.03, q.size))
    r = power_law_fit(q, i, None, fit_background=False)
    slope, icpt = np.polyfit(np.log(q), np.log(i), 1)
    assert r["exponent"] == pytest.approx(-slope, rel=1e-5)
    assert r["constant"] == pytest.approx(math.exp(icpt), rel=1e-4)


def test_porod_with_n_held_at_four() -> None:
    q = np.geomspace(0.05, 0.4, 40)
    i = 7e-6 * q**-4 + 0.2
    r = power_law_fit(q, i, 0.02 * i, n_fixed=4.0)
    assert r["exponent"] == 4.0 and r["exponent_err"] == 0.0
    assert r["constant"] == pytest.approx(7e-6, rel=1e-4)


def test_power_law_rejects_a_narrow_range() -> None:
    q = np.linspace(0.1, 0.12, 20)
    with pytest.raises(ValueError, match="too narrow"):
        power_law_fit(q, q**-3, None)


def test_transforms_values_and_error_propagation() -> None:
    q = np.array([0.01, 0.02, 0.05])
    i = np.array([100.0, 50.0, 8.0])
    d = np.array([5.0, 2.0, 0.5])
    k = transform("kratky", q, i, d)
    assert k["y"] == pytest.approx(list(q**2 * i)) and k["y_err"] == pytest.approx(list(q**2 * d))
    p = transform("porod", q, i, d)
    assert p["y"] == pytest.approx(list(i * q**4)) and p["y_err"] == pytest.approx(list(q**4 * d))
    z = transform("zimm", q, i, d)
    assert z["x"] == pytest.approx(list(q**2)) and z["y"] == pytest.approx(list(1 / i))
    assert z["y_err"] == pytest.approx(list(d / i**2))
    g = transform("guinier", q, i, d)
    assert g["y"] == pytest.approx(list(np.log(i))) and g["y_err"] == pytest.approx(list(d / i))
    kd = transform("kratky_dimensionless", q, i, d, rg=20.0, i0=120.0)
    assert kd["x"] == pytest.approx(list(q * 20.0)) and kd["y"] == pytest.approx(
        list((q * 20) ** 2 * i / 120.0)
    )
    assert "Å⁻¹" in k["x_label"]


def test_transform_names_follow_the_q_unit() -> None:
    assert (
        "nm⁻²"
        in transform("kratky", np.array([0.1, 0.2]), np.array([1.0, 2.0]), None, "1/nm")["y_label"]
    )


# ── form factors against independent integrals ─────────────────────────────────────────────


def test_sphere_zero_q_limit_is_the_closed_form() -> None:
    v = 4 / 3 * math.pi * 50.0**3
    assert sphere_intensity(np.array([1e-9]), 0.02, 50.0, 3.0, 0.0, 0.1)[0] == pytest.approx(
        0.02 * 1e-4 * 9.0 * v + 0.1, rel=1e-9
    )


def test_sphere_matches_a_radial_integral() -> None:
    for r in (20.0, 200.0):
        for q in (0.003, 0.05, 0.3):
            f = integrate.quad(
                lambda x, q=q: 3.0 * np.sinc(q * x / np.pi) * 4 * np.pi * x * x,
                0,
                r,
                epsrel=1e-11,
                limit=400,
            )[0]
            ref = 0.02 * 1e-4 * f * f / (4 / 3 * math.pi * r**3)
            assert sphere_intensity(np.array([q]), 0.02, r, 3.0, 0.0, 0.0)[0] == pytest.approx(
                ref, rel=1e-8
            )


def test_shell_matches_a_radial_integral() -> None:
    rc, t, dc, ds = 30.0, 10.0, 2.0, 5.0
    for q in (0.004, 0.06, 0.25):
        f = integrate.quad(
            lambda x, q=q: dc * np.sinc(q * x / np.pi) * 4 * np.pi * x * x,
            0,
            rc,
            epsrel=1e-11,
            limit=400,
        )[0]
        f += integrate.quad(
            lambda x, q=q: ds * np.sinc(q * x / np.pi) * 4 * np.pi * x * x,
            rc,
            rc + t,
            epsrel=1e-11,
            limit=400,
        )[0]
        ref = 0.02 * 1e-4 * f * f / (4 / 3 * math.pi * (rc + t) ** 3)
        assert shell_intensity(np.array([q]), 0.02, rc, t, dc, ds, 0.0)[0] == pytest.approx(
            ref, rel=1e-8
        )


def test_cylinder_matches_a_dense_orientation_average() -> None:
    from scipy.special import j1

    r, length = 20.0, 200.0
    for q in (0.005, 0.05, 0.2):
        a = (np.arange(20000) + 0.5) * (math.pi / 2) / 20000
        x = q * r * np.sin(a)
        y = q * length * np.cos(a) / 2
        amp = (2 * j1(x) / x) * (np.sin(y) / y)
        ref = (
            0.02
            * 1e-4
            * 9.0
            * (math.pi * r * r * length)
            * float(np.sum(amp**2 * np.sin(a)) * (math.pi / 2) / 20000)
        )
        assert cylinder_intensity(np.array([q]), 0.02, r, length, 3.0, 0.0)[0] == pytest.approx(
            ref, rel=2e-6
        )


def test_cylinder_zero_q_limit() -> None:
    v = math.pi * 20.0**2 * 200.0
    assert cylinder_intensity(np.array([1e-9]), 0.02, 20.0, 200.0, 3.0, 0.0)[0] == pytest.approx(
        0.02 * 1e-4 * 9.0 * v, rel=1e-9
    )


def test_models_are_in_the_curve_fit_list_but_not_the_default_scan() -> None:
    names = ("SANS sphere", "SANS spherical shell", "SANS cylinder")
    for n in names:
        assert FIT_MODELS[n]["category"] == "SANS"
        assert n not in default_candidates(10_000)
    y = evaluate("SANS sphere", Q, [0.01, 50.0, 3.0, 0.0, 0.0])
    assert y == pytest.approx(sphere_intensity(Q, 0.01, 50.0, 3.0, 0.0, 0.0))


# ── routes ─────────────────────────────────────────────────────────────────────────────────


def test_guinier_route_returns_a_typed_result() -> None:
    q, i, s = _sphere_data(50.0)
    r = client.post(
        "/api/sans/guinier", json={"q": q.tolist(), "i": i.tolist(), "di": s.tolist(), "auto": True}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["size"] == pytest.approx(math.sqrt(0.6) * 50.0, rel=0.02)
    assert body["length_unit"] == "Å" and body["size_name"] == "Rg"
    nm = client.post(
        "/api/sans/guinier",
        json={"q": (q * 10).tolist(), "i": i.tolist(), "q_unit": "1/nm", "auto": True},
    ).json()
    assert nm["length_unit"] == "nm" and nm["size"] == pytest.approx(body["size"] / 10, rel=0.03)


def test_slit_smeared_data_get_no_radius_and_the_power_law_is_smeared() -> None:
    # Changed on purpose (resolution lane): the power law no longer refuses slit data, it
    # smears the model by the slit (tests/test_calc_sans_resolution.py); Guinier still refuses.
    q, i, _ = _sphere_data(50.0)
    body = {"q": q.tolist(), "i": i.tolist(), "slit_length": 0.117}
    r = client.post("/api/sans/guinier", json=body)
    assert r.status_code == 422
    assert "slit smeared" in r.json()["detail"] and "0.117" in r.json()["detail"]
    p = client.post("/api/sans/power-law", json=body)
    assert p.status_code == 200 and p.json()["smearing"] == "slit"
    t = client.post(
        "/api/sans/transform",
        json={"q": q.tolist(), "i": i.tolist(), "slit_length": 0.117, "kind": "kratky"},
    )
    assert t.status_code == 200 and t.json()["slit_smeared"] is True


def test_transform_route_maps_indices_back_to_the_input_rows() -> None:
    q = [0.0, 0.01, 0.02, 0.03, 0.04]
    i = [1.0, 5.0, 4.0, 3.0, 2.0]
    r = client.post("/api/sans/transform", json={"q": q, "i": i, "kind": "zimm", "q_min": 0.02})
    assert r.status_code == 200
    assert r.json()["used_indices"] == [2, 3, 4]


def test_route_errors_are_422_not_500() -> None:
    assert client.post("/api/sans/guinier", json={"q": [1, 2], "i": [1]}).status_code == 422
    assert client.post("/api/sans/guinier", json={"q": [0.1, 0.2], "i": [1, 2]}).status_code == 422
    assert (
        client.post(
            "/api/sans/power-law", json={"q": [0.1, 0.11, 0.12, 0.13], "i": [1, 2, 3, 4]}
        ).status_code
        == 422
    )


# ── round two: notes, holds, starting values ────────────────────────────────────────────────


def test_the_skip_note_says_only_what_was_found() -> None:
    q = np.geomspace(0.001, 0.2, 140)
    clean = sphere_intensity(q, 0.01, 40.0, 3.0, 0.0, 0.0)
    up = clean * (1 + 2.0 * np.exp(-((q / 0.0012) ** 2)))
    note = guinier_fit(q, up, 0.01 * up, "sphere", auto=True)["notes"][0]
    assert "upturn" in note and "left out" in note
    # a curve with no upturn never claims one
    flat = guinier_fit(q, clean, 0.01 * clean, "sphere", auto=True)
    assert all("upturn" not in n for n in flat["notes"])


def test_models_list_carries_the_default_holds_and_the_reason() -> None:
    models = {m["name"]: m for m in client.get("/api/fitting/models").json()["models"]}
    sph = models["SANS sphere"]
    assert sph["hold"] == [False, False, True, True, False]
    assert "scale times contrast squared" in sph["note"]
    assert models["SANS spherical shell"]["hold"] == [False, False, False, True, True, False]
    assert models["SANS cylinder"]["hold"] == [False, False, False, True, False]
    assert not any(models["Gaussian"]["hold"]) and models["Gaussian"]["note"] == ""


@pytest.mark.parametrize("radius", [20.0, 50.0, 100.0, 200.0])
def test_sphere_guess_starts_near_the_truth_and_the_fit_recovers_it(radius: float) -> None:
    q = np.geomspace(0.003, 0.3, 100)
    clean = sphere_intensity(q, 0.01, radius, 3.0, 0.0, 0.02)
    rng = np.random.default_rng(int(radius))
    sig = 0.05 * clean + 1e-4
    y = clean + rng.normal(0, sig)
    g = client.post(
        "/api/fitting/autoguess", json={"model": "SANS sphere", "x": q.tolist(), "y": y.tolist()}
    ).json()["p0"]
    assert g[1] == pytest.approx(radius, rel=0.12)
    hold = [False, False, True, True, False]
    p0 = [3.0 if k == 2 else 0.0 if k == 3 else g[k] for k in range(5)]
    r = client.post(
        "/api/fitting/fit",
        json={
            "model": "SANS sphere",
            "x": q.tolist(),
            "y": y.tolist(),
            "dy": sig.tolist(),
            "p0": p0,
            "fixed": hold,
        },
    ).json()
    assert r["params"][1] == pytest.approx(radius, rel=0.03)
    assert all(
        e is not None and math.isfinite(e) and e > 0
        for k, e in enumerate(r["errors"])
        if not hold[k]
    )


def test_shell_and_cylinder_guesses_give_finite_starts_at_the_right_scale() -> None:
    q = np.geomspace(0.003, 0.3, 100)
    for name, y in (
        ("SANS spherical shell", shell_intensity(q, 0.01, 40.0, 10.0, 0.0, 3.0, 0.01)),
        ("SANS cylinder", cylinder_intensity(q, 0.01, 20.0, 200.0, 3.0, 0.01)),
    ):
        g = client.post(
            "/api/fitting/autoguess", json={"model": name, "x": q.tolist(), "y": y.tolist()}
        ).json()["p0"]
        assert all(v is not None and math.isfinite(v) for v in g)
        model = np.asarray(evaluate(name, q[:3], g))
        assert model[0] == pytest.approx(y[0], rel=0.5)  # the Q = 0 intensity is matched


def test_derived_labels_say_no_intensity_unit_when_the_file_gave_none() -> None:
    q = np.array([0.1, 0.2, 0.3])
    i = np.array([5.0, 4.0, 3.0])
    assert transform("kratky", q, i)["y_label"] == "Q²·I (Å⁻²)"
    assert transform("kratky", q, i, None, "1/A", "1/cm")["y_label"] == "Q²·I (1/cm·Å⁻²)"
    assert transform("zimm", q, i)["y_label"] == "1/I"
    r = client.post(
        "/api/sans/transform", json={"q": q.tolist(), "i": i.tolist(), "kind": "porod"}
    ).json()
    assert "cm" not in r["y_label"]


def test_a_request_without_held_flags_holds_the_model_default() -> None:
    """A batch or a recipe that sends no flags must not free the contrast the window holds."""
    q = np.linspace(0.005, 0.3, 120)
    i = sphere_intensity(q, 0.01, 60.0, 3.0, 0.0, 0.02)
    body = {"model": "SANS sphere", "x": q.tolist(), "y": i.tolist()}
    r = client.post("/api/fitting/fit", json=body)
    assert r.status_code == 200, r.text
    body = r.json()
    names = FIT_MODELS["SANS sphere"]["paramNames"]
    k = names.index("contrast (1e-6 Å⁻²)")
    assert body["params"][k] == pytest.approx(3.0) and body["errors"][k] is None
    assert body["nFree"] == 3
    free = [e for n, e in enumerate(body["errors"]) if n not in (2, 3)]
    assert all(e is not None and np.isfinite(e) for e in free)


def test_a_global_fit_without_held_flags_holds_the_model_default() -> None:
    q = np.linspace(0.005, 0.3, 120)
    sets = [{"x": q.tolist(), "y": sphere_intensity(q, 0.01, r, 3.0, 0.0, 0.02).tolist()}
            for r in (55.0, 65.0)]
    r = client.post("/api/fitting/global", json={"model": "SANS sphere", "datasets": sets})
    assert r.status_code == 200, r.text
    k = FIT_MODELS["SANS sphere"]["paramNames"].index("contrast (1e-6 Å⁻²)")
    for row in r.json()["params"]:
        assert row[k] == pytest.approx(3.0)

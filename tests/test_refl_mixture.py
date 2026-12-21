"""Reflectivity mixture of two stacks that do not interfere (calc.refl_mixture)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.refl_fit import fit_reflectivity, model_curves

SI, SIO2 = 2.07e-6, 3.47e-6


def abeles(q, layers):
    """Independent reflectivity: characteristic-matrix method (no shared code).

    layers: [(thickness, sld, isld_absorption_positive, roughness_above)], top = incident."""
    q = np.asarray(q, float)
    k = [np.sqrt((q / 2) ** 2 - 4 * np.pi * (s - 1j * a)) for _, s, a, _ in layers]
    n = len(layers)
    m = [np.eye(2, dtype=complex)[None].repeat(q.size, 0) for _ in range(1)][0]
    for j in range(n - 1):
        kj, kk = k[j], k[j + 1]
        r = (kj - kk) / (kj + kk) * np.exp(-2 * kj * kk * layers[j + 1][3] ** 2)
        i = np.zeros((q.size, 2, 2), complex)
        i[:, 0, 0] = i[:, 1, 1] = 1
        i[:, 0, 1] = i[:, 1, 0] = r
        if j >= 1:
            ph = np.zeros((q.size, 2, 2), complex)
            ph[:, 0, 0] = np.exp(-1j * kj * layers[j][0])
            ph[:, 1, 1] = np.exp(1j * kj * layers[j][0])
            m = m @ ph
        m = m @ i
    return np.abs(m[:, 1, 0] / m[:, 0, 0]) ** 2


def spec(name, value, vary=False, lo=None, hi=None, tie=None):
    return {"name": name, "value": value, "vary": vary, "min": lo, "max": hi, "tie": tie}


def model(f=0.2, t1=300.0, t2=0.0, vary=False):
    ps = [spec("L0.sld", 0.0), spec("L1.thickness", t1, vary, t1 * .5, t1 * 1.5),
          spec("L1.sld", 6e-6), spec("L1.roughness", 5.0), spec("L2.sld", SI),
          spec("L2.roughness", 3.0), spec("scale", 1.0), spec("background", 0.0)]
    ps += [spec("B.L0.sld", 0.0), spec("B.L1.sld", SI, tie="L2.sld"),
           spec("B.L1.roughness", 3.0, tie="L2.roughness"),
           spec("mix.fraction", f, vary, 0.0, 1.0)]
    return ps


Q = np.linspace(0.01, 0.2, 150)


def test_mixture_equals_independent_numpy_sum() -> None:
    f = 0.3
    (r,) = model_curves(model(f), list(Q), [None])
    a = abeles(Q, [(0, 0, 0, 0), (300, 6e-6, 0, 5), (0, SI, 0, 3)])
    b = abeles(Q, [(0, 0, 0, 0), (0, SI, 0, 3)])
    np.testing.assert_allclose(r, (1 - f) * a + f * b, rtol=1e-9)


def test_fraction_is_recovered_and_both_profiles_reported() -> None:
    rng = np.random.default_rng(1)
    (truth,) = model_curves(model(0.25), list(Q), [None])
    dr = 0.03 * truth
    r = truth + rng.normal(0, dr)
    out = fit_reflectivity(model(0.1, t1=290.0, vary=True),
                           [{"q": Q, "r": r, "dr": dr}])
    p = {x["name"]: x for x in out["parameters"]}
    assert abs(p["mix.fraction"]["value"] - 0.25) < 4 * p["mix.fraction"]["stderr"]
    assert out["mixture"]["stacks"][1].startswith("stack 2")
    assert [s["stack"][:7] for s in out["sld_profiles"]] == ["stack 1", "stack 2"]


@pytest.mark.parametrize("bad, text", [
    (lambda ps: [p for p in ps if p["name"] != "mix.fraction"], "share of the area"),
    (lambda ps: [p for p in ps if not p["name"].startswith("B.")], "no second stack"),
    (lambda ps: [*ps, spec("B.scale", 1.0)], "layer fields only"),
    (lambda ps: [{**p, "value": 1.5} if p["name"] == "mix.fraction" else p for p in ps],
     "between 0 and 1"),
])
def test_bad_mixtures_are_refused(bad, text) -> None:
    with pytest.raises(ValueError, match=text):
        model_curves(bad(model()), list(Q), [None])


def test_route_fits_a_mixture_and_refuses_dream(client) -> None:
    (truth,) = model_curves(model(0.25), list(Q), [None])
    body = {"parameters": model(0.2, t1=295.0, vary=True),
            "channels": [{"q": Q.tolist(), "r": truth.tolist(), "dr": (0.02 * truth).tolist()}]}
    res = client.post("/api/reflectivity/fit", json=body)
    assert res.status_code == 200, res.text
    fitted = {p["name"]: p["value"] for p in res.json()["parameters"]}
    assert abs(fitted["mix.fraction"] - 0.25) < 0.01
    dream = client.post("/api/reflectivity/dream", json=body)
    assert dream.status_code == 422 and "mixture" in dream.json()["detail"]


def test_report_figures_name_both_stacks() -> None:
    from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

    curves = {"channels": [], "sld": [
        {"spin": None, "stack": "stack 1 · 90.0 %", "z": [0, 1], "sld": [1e-6, 2e-6]},
        {"spin": None, "stack": "stack 2 · 10.0 %", "z": [0, 1], "sld": [1e-6, 2e-6]}]}
    titles = [b["title"] if "title" in b else str(b) for b in refl_fit_figure_blocks(curves, "dr")]
    assert any("stack 1" in t for t in titles) and any("stack 2" in t for t in titles)

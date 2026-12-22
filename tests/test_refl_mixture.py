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


def test_route_fits_a_mixture_and_queues_dream(client) -> None:
    (truth,) = model_curves(model(0.25), list(Q), [None])
    body = {"parameters": model(0.2, t1=295.0, vary=True),
            "channels": [{"q": Q.tolist(), "r": truth.tolist(), "dr": (0.02 * truth).tolist()}]}
    res = client.post("/api/reflectivity/fit", json=body)
    assert res.status_code == 200, res.text
    fitted = {p["name"]: p["value"] for p in res.json()["parameters"]}
    assert abs(fitted["mix.fraction"] - 0.25) < 0.01
    # DREAM samples the mixture too (it used to be refused; tests/test_refl_dream_mixture.py).
    dream = client.post("/api/reflectivity/dream", json={**body, "samples": 600, "burn": 10})
    assert dream.status_code == 200, dream.text


def test_both_stacks_share_one_depth_axis_and_one_sld_figure() -> None:
    from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

    (truth,) = model_curves(model(0.25), list(Q), [None])
    out = fit_reflectivity(model(0.25), [{"q": Q, "r": truth, "dr": 0.03 * truth}])
    first, second = out["sld_profiles"]
    assert first["z"] == second["z"]  # the bare substrate is a step on the film's axis
    # distance from the substrate surface: the substrate on the left, the ambient at the far end
    assert second["sld"][-1] == pytest.approx(0.0, abs=1e-12)
    assert second["sld"][0] == pytest.approx(SI)
    blocks = [b for b in refl_fit_figure_blocks(
        {"channels": out["curves"], "sld": out["sld_profiles"]}, "dr") if "SLD" in b["name"]]
    assert len(blocks) == 1  # one figure, both stacks
    data = blocks[0]["spec"]["dataset"]
    assert data["labels"] == [first["stack"], second["stack"]]
    assert [row[1] for row in data["values"]][0] == pytest.approx(SI)
    assert blocks[0]["spec"]["overrides"]["legend"]["show"] is True


def test_report_blocks_split_by_spin_and_keep_unmixed_profiles_alone() -> None:
    from quantized.calc.report_emit_refl_figures import refl_fit_figure_blocks

    z = [0.0, 1.0]
    prof = [{"spin": s, "stack": f"stack {k} · 50.0 %", "z": z, "sld": [1e-6, 2e-6]}
            for s in ("+", "-") for k in (1, 2)]
    names = [b["name"] for b in refl_fit_figure_blocks({"channels": [], "sld": prof}, "dr")]
    assert names == ["SLD profile (+)", "SLD profile (-)"]
    plain = [{"spin": None, "z": z, "sld": [1e-6, 2e-6]}]
    assert [b["name"] for b in refl_fit_figure_blocks({"channels": [], "sld": plain}, "dr")] == [
        "SLD profile"]


def test_depth_axis_reaches_every_drawn_stacks_plateaus() -> None:
    """A rough substrate interface (stack 1's, and stack 2's tied to it) reaches far beyond the
    50 A padding: the SLD figure's depth axis ends where every drawn profile is flat again, at the
    substrate's SLD before the film and the ambient's after it (both stacks, one shared axis,
    measured from the substrate surface)."""
    ps = [{**p, "value": 30.0} if p["name"] == "L2.roughness" else p for p in model(0.3)]
    ps = [{**p, "vary": True, "min": 0.0, "max": 1.0} if p["name"] == "mix.fraction" else p
          for p in ps]
    (r,) = model_curves(ps, list(Q), [None])
    out = fit_reflectivity(ps, [{"q": Q, "r": r, "dr": 0.03 * r}])
    profiles = out["sld_profiles"]
    assert len(profiles) == 2
    assert len({(p["z"][0], p["z"][-1]) for p in profiles}) == 1  # one shared depth axis
    tol = 1e-3 * SI
    for p in profiles:
        assert abs(p["sld"][-1] - 0.0) < tol, f"{p['stack']}: the ambient is cut off"
        assert abs(p["sld"][0] - SI) < tol, f"{p['stack']}: the substrate is cut off"

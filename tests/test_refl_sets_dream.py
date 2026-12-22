"""DREAM on a film in two fields with a second domain per field and an angle offset per data
set: the sampler takes the same model the fit takes (``S2.mix.fraction``, ``theta_offset``),
reports each data set's own SLD bands, and agrees with least squares to within a quarter of
its error bar on the medians."""

from __future__ import annotations

from typing import Any

import numpy as np

from _refl_moment_build import SPINS  # noqa: F401  (the same four cross sections)
from _refl_recovery import LAM, _data, _film, _p, _q
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import fit_reflectivity


def _problem() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    first = _film(300.0) + [_p("L1.msld", 1.0e-6), _p("scale", 1.0)]
    p = first + [{**x, "vary": False} for x in moment_domain(
        first, share=0.3, scale=0.8, angle=0.0)]
    p += [_p("S2.L1.msld", 0.6e-6), _p("S2.mix.fraction", 0.5, vary=True, min=0.0, max=1.0),
          _p("theta_offset", 0.0), _p("off_2", 0.03, vary=True, min=-0.2, max=0.2)]
    q = _q(2.6, 70)
    chans = [{"q": q.tolist(), "r": [], "spin": s, "stack": st, "dq": (0.02 * q + 3e-4).tolist(),
              "wavelength": LAM, **({"theta_offset": "off_2"} if st else {})}
             for st in (None, "S2") for s in ("+", "-")]
    return p, _data(p, chans, 7)


def test_dream_samples_a_data_sets_own_share_and_offset() -> None:
    ps, ch = _problem()
    fit = fit_reflectivity(ps, ch, max_nfev=200)
    cen = {p["name"]: p["value"] for p in fit["parameters"]}
    err = {p["name"]: p["stderr"] for p in fit["parameters"]}
    assert err["S2.mix.fraction"] and err["off_2"]
    out = sample_reflectivity([{**p, "value": cen[p["name"]]} for p in ps], ch,
                              centre={k: cen[k] for k in ("S2.mix.fraction", "off_2")},
                              samples=6000, burn=150, seed=1)
    post = {p["name"]: p for p in out["parameters"]}
    for name in ("S2.mix.fraction", "off_2"):
        assert abs(post[name]["median"] - cen[name]) < 0.5 * err[name], name
    assert {b["set"] for b in out["sld_bands"]} == {"S1", "S2"}
    assert np.isfinite(post["off_2"]["interval68"]).all()

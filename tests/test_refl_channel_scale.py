"""Scale and background belong to a data set: each curve may name its own; a joint fit finds each.

Synthetic data with two KNOWN scales (1.00 and 0.85) and two known backgrounds: the fit recovers
them within their errors when they are separate, the engine's own free count is right in every
way of sharing them, and forcing one scale on both is a clearly worse fit. DREAM and the evaluate
path read the same names.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from _refl_recovery import _data, _film, _p, _q, _spread
from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity

SCALES = (1.00, 0.85)
BACKGROUNDS = (2e-7, 6e-7)


def _truth() -> list[dict[str, Any]]:
    return [
        *_film(300.0, ("t",)),
        _p("scale", SCALES[0]),
        _p("scale_b", SCALES[1]),
        _p("background", BACKGROUNDS[0]),
        _p("background_b", BACKGROUNDS[1]),
    ]


def _chans() -> list[dict[str, Any]]:
    q = _q(2.6, 110).tolist()
    return [{"q": q, "r": []}, {"q": q, "r": [], "scale": "scale_b", "background": "background_b"}]


def _start(
    truth: list[dict[str, Any]], vary: dict[str, dict[str, Any]], seed: int = 3
) -> list[dict[str, Any]]:
    """Start away from the truth; `vary` says what each scale-like name does (free, tied, fixed)."""
    out = []
    for p in truth:
        if p["name"] in vary:
            spec = vary[p["name"]]
            p = {
                **p,
                "value": spec.get("start", p["value"]),
                "vary": spec.get("vary", False),
                "min": spec.get("min", 0.0),
                "max": spec.get("max", 2.0 if "scale" in p["name"] else 1e-5),
                **({"tie": spec["tie"]} if "tie" in spec else {}),
            }
        out.append(p)
    return _spread(out, np.random.default_rng(seed), 0.1)


def _fit(
    vary: dict[str, dict[str, Any]], chans: list[dict[str, Any]] | None = None, seed: int = 11
) -> dict[str, Any]:
    chans = chans or _chans()
    used = {c.get(k, k) for c in chans for k in ("scale", "background")}
    # The engine refuses a scale-like parameter no curve names: send only the ones a curve uses.
    truth = [
        p
        for p in _truth()
        if not (p["name"].startswith(("scale", "background")) and p["name"] not in used)
    ]
    data = _data(truth, chans, seed)
    return fit_reflectivity(_start(truth, vary), data, max_nfev=500)


FREE_BOTH = {"scale": {"vary": True, "start": 1.1}, "scale_b": {"vary": True, "start": 0.7}}


def test_two_known_scales_are_recovered_within_their_errors_when_separate() -> None:
    out = _fit(
        {
            **FREE_BOTH,
            "background": {"vary": True, "start": 1e-7},
            "background_b": {"vary": True, "start": 9e-7},
        }
    )
    by = {p["name"]: p for p in out["parameters"]}
    for name, want in (
        ("scale", SCALES[0]),
        ("scale_b", SCALES[1]),
        ("background", BACKGROUNDS[0]),
        ("background_b", BACKGROUNDS[1]),
    ):
        assert by[name]["stderr"], name
        assert abs(by[name]["value"] - want) < 3 * by[name]["stderr"], (
            name,
            by[name]["value"],
            want,
            by[name]["stderr"],
        )
    assert out["reduced_chi2"] < 1.6


def test_the_engines_free_count_in_every_state() -> None:
    thickness = 1  # L1.thickness is free in every run below
    fixed = _fit({})
    one = _fit({"scale": {"vary": True}, "scale_b": {"tie": "scale"}})
    separate = _fit(FREE_BOTH)
    one_name = _fit(
        {"scale": {"vary": True}},
        [{**c, "scale": "scale", "background": "background"} for c in _chans()],
    )
    assert fixed["n_free"] == thickness
    assert one["n_free"] == thickness + 1  # a tie is not a free parameter
    assert one_name["n_free"] == thickness + 1  # both curves name the same scale
    assert separate["n_free"] == thickness + 2


def test_forcing_one_scale_on_both_is_clearly_worse() -> None:
    separate = _fit(FREE_BOTH)
    forced = _fit({"scale": {"vary": True}, "scale_b": {"tie": "scale"}})
    assert separate["reduced_chi2"] < 1.6
    assert forced["reduced_chi2"] > 2.5 * separate["reduced_chi2"], (
        forced["reduced_chi2"],
        separate["reduced_chi2"],
    )
    # The unforced fit's difference is the known one: 15 %.
    by = {p["name"]: p for p in separate["parameters"]}
    assert 0.12 < 1 - by["scale_b"]["value"] / by["scale"]["value"] < 0.18


def test_evaluate_and_dream_read_each_curves_own_names() -> None:
    truth = _truth()
    chans = _data(truth, _chans(), 5)
    curves = evaluate_reflectivity([{**p, "vary": False} for p in truth], chans)["curves"]
    ratio = np.array(curves[1]["model"]) / np.array(curves[0]["model"])
    assert (
        0.8 < float(np.median(ratio)) < 0.9
    )  # the second curve is the first x 0.85 (plus its own background)
    start = _start(truth, FREE_BOTH)
    post = sample_reflectivity(start, chans, samples=400, burn=40, pop=5, seed=2)
    p = {x["name"]: x for x in post["parameters"]}
    assert "scale_b" in p and abs(p["scale_b"]["median"] - SCALES[1]) < 0.08
    assert abs(p["scale"]["median"] - SCALES[0]) < 0.08

"""Magnetic dead layers: ``L{i}.dead_above`` / ``L{i}.dead_below`` (``calc/refl_dead.py``).

The oracle is refl1d's ``Magnetism(dead_below=, dead_above=)`` (``golden/refl_dead_refl1d.json``,
``tools/freeze_refl_dead_fixture.py``): scalar polarised and spin-flip, one and two magnetic
layers, rough, absorbing, up to the layer all dead but 6 A. The rest checks that the engine
writes the dead layers as the rows the module says, in repeats, a second stack and a data set's
own cells, that what cannot be is refused, and that the slope at the fit's step is clean.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity, residual_function

DOC = json.loads((Path(__file__).parent / "golden" / "refl_dead_refl1d.json")
                 .read_text(encoding="utf-8"))
CASES: dict[str, dict[str, Any]] = DOC["cases"]
SPINS = ("+", "+-", "-+", "-")  # ++, +-, -+, -- (the fixture's order)


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _request(c: dict[str, Any], declare_zero: bool = False
             ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    lay = c["layers"]
    n = len(lay["thickness"])
    ps: list[dict[str, Any]] = []
    for i in range(n):
        ps.append(_p(f"L{i}.sld", lay["sld"][i]))
        if 0 < i < n - 1:
            ps.append(_p(f"L{i}.thickness", lay["thickness"][i]))
        if i:
            ps.append(_p(f"L{i}.roughness", lay["roughness"][i]))
        if lay["isld"][i]:
            ps.append(_p(f"L{i}.isld", lay["isld"][i]))
        if lay["msld"][i]:
            ps += [_p(f"L{i}.msld", lay["msld"][i]), _p(f"L{i}.mangle", lay["mangle"][i])]
            for f in ("dead_above", "dead_below"):
                if lay[f][i] or declare_zero:
                    ps.append(_p(f"L{i}.{f}", lay[f][i]))
    q = c["q"]
    chans = [{"q": q, "r": [1.0] * len(q), "dr": [1.0] * len(q), "spin": s} for s in SPINS]
    return ps, chans


def _curves(ps: list[dict[str, Any]], chans: list[dict[str, Any]]) -> Any:
    return np.array([c["model"] for c in evaluate_reflectivity(ps, chans)["curves"]])


@pytest.mark.parametrize("name", [k for k in CASES if k != "zero_dead"])
def test_all_four_cross_sections_equal_refl1d(name: str) -> None:
    c = CASES[name]
    got = _curves(*_request(c))
    np.testing.assert_allclose(got, np.asarray(c["refl1d"]), rtol=1e-7, atol=2e-9)


def test_dead_layers_of_zero_are_the_stack_without_them_to_the_roughness_composition() -> None:
    """A dead layer declared as 0 A is a row of no thickness: two Nevot-Croce interfaces at one
    plane instead of one, which differs from the stack without it (and from refl1d, which
    merges the two boundaries) by about 1e-6 here, more for rough neighbours. It is a
    continuous model, so a fit can leave 0 (the slope at 0 is the true one)."""
    c = CASES["zero_dead"]
    declared = _curves(*_request(c, declare_zero=True))
    absent = _curves(*_request(c))
    np.testing.assert_allclose(declared, absent, rtol=1e-4, atol=1e-8)
    np.testing.assert_allclose(absent, np.asarray(c["refl1d"]), rtol=1e-7, atol=2e-9)


def _film(da: float | None, db: float | None, m: float = 1.5e-6, angle: float = 0.0,
          extra: float = 0.0) -> list[dict[str, Any]]:
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 300.0), _p("L1.sld", 4e-6),
          _p("L1.roughness", 5.0 + extra), _p("L1.msld", m), _p("L1.mangle", angle),
          _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]
    if da is not None:
        ps.append(_p("L1.dead_above", da))
    if db is not None:
        ps.append(_p("L1.dead_below", db))
    return ps


def _chans(spins: tuple[str, ...] = SPINS, n: int = 60) -> list[dict[str, Any]]:
    q = np.linspace(0.01, 0.2, n).tolist()
    return [{"q": q, "r": [1.0] * n, "dr": [1.0] * n, "spin": s} for s in spins]


def test_a_dead_layer_is_the_layer_written_as_three_layers() -> None:
    """The row rule, spelled out: dead_above and the core carry the layer's own roughness, the
    dead_below row the next layer's, the dead rows have no moment."""
    split = [_p("L0.sld", 0.0), _p("L1.thickness", 20.0), _p("L1.sld", 4e-6),
             _p("L1.roughness", 5.0), _p("L2.thickness", 250.0), _p("L2.sld", 4e-6),
             _p("L2.roughness", 5.0), _p("L2.msld", 1.5e-6), _p("L2.mangle", 40.0),
             _p("L3.thickness", 30.0), _p("L3.sld", 4e-6), _p("L3.roughness", 3.0),
             _p("L4.sld", 2.07e-6), _p("L4.roughness", 3.0)]
    one = _film(20.0, 30.0, angle=40.0)
    one = [p if p["name"] != "L1.thickness" else _p("L1.thickness", 300.0) for p in one]
    np.testing.assert_allclose(_curves(one, _chans()), _curves(split, _chans()), rtol=1e-12)


def test_no_dead_layer_given_changes_no_bit() -> None:
    plain = _curves(_film(None, None), _chans())
    again = _curves(_film(None, None), _chans())
    np.testing.assert_array_equal(plain, again)
    assert not np.array_equal(plain, _curves(_film(25.0, None), _chans()))


def test_dead_layers_follow_repeats() -> None:
    """A block of period [L1, L2] with a dead layer on L1 equals the period written out."""
    def model(count: int) -> list[dict[str, Any]]:
        ps = [_p("L0.sld", 0.0)]
        for i in (1, 2):
            ps += [_p(f"L{i}.thickness", 60.0 - 10 * i), _p(f"L{i}.sld", 3e-6 + i * 1e-6),
                   _p(f"L{i}.roughness", 3.0)]
        ps += [_p("L1.msld", 1.2e-6), _p("L1.dead_above", 8.0), _p("L1.dead_below", 6.0),
               _p("L3.sld", 2.07e-6), _p("L3.roughness", 3.0)]
        return ps

    chans = _chans(("+", "-"), 40)
    blocks = [{"first": 1, "last": 2, "count": 5}]
    rep = evaluate_reflectivity(model(5), chans, repeats=blocks)
    written = [_p("L0.sld", 0.0)]
    n = 0
    for _ in range(5):
        for i in (1, 2):
            n += 1
            written += [_p(f"L{n}.thickness", 60.0 - 10 * i), _p(f"L{n}.sld", 3e-6 + i * 1e-6),
                        _p(f"L{n}.roughness", 3.0)]
            if i == 1:
                written += [_p(f"L{n}.msld", 1.2e-6), _p(f"L{n}.dead_above", 8.0),
                            _p(f"L{n}.dead_below", 6.0)]
    written += [_p(f"L{n + 1}.sld", 2.07e-6), _p(f"L{n + 1}.roughness", 3.0)]
    ref = evaluate_reflectivity(written, chans)
    # the magnetic edge under a block's layer takes the NEXT ROW's roughness in the compact
    # rows (refl_dead header): the written-out model has L2's here too, so they agree
    for a, b in zip(rep["curves"], ref["curves"], strict=True):
        np.testing.assert_allclose(a["model"], b["model"], rtol=1e-9)


def test_per_data_set_dead_layers_and_ties() -> None:
    ps = _film(20.0, 10.0) + [_p("S2.L1.dead_above", 60.0)]
    chans = _chans(("+", "-"), 30) + [{**c, "stack": "S2"} for c in _chans(("+", "-"), 30)]
    out = evaluate_reflectivity(ps, chans)["curves"]
    first = evaluate_reflectivity(_film(20.0, 10.0), _chans(("+", "-"), 30))["curves"]
    second = evaluate_reflectivity(_film(60.0, 10.0), _chans(("+", "-"), 30))["curves"]
    for k in range(2):
        np.testing.assert_allclose(out[k]["model"], first[k]["model"], rtol=1e-12)
        np.testing.assert_allclose(out[2 + k]["model"], second[k]["model"], rtol=1e-12)
    tied = [{**p, "tie": "L1.dead_above"} if p["name"] == "S2.L1.dead_above" else p
            for p in ps]
    out2 = evaluate_reflectivity(tied, chans)["curves"]
    np.testing.assert_allclose(out2[2]["model"], first[0]["model"], rtol=1e-12)


def test_what_cannot_be_is_refused_in_a_sentence() -> None:
    with pytest.raises(ValueError, match="thicker than the layer"):
        evaluate_reflectivity(_film(200.0, 150.0), _chans())
    with pytest.raises(ValueError, match="needs L1.msld"):
        evaluate_reflectivity([p for p in _film(5.0, None) if p["name"] != "L1.msld"
                               and p["name"] != "L1.mangle"], _chans(("+",)))
    with pytest.raises(ValueError, match="substrate"):
        evaluate_reflectivity(_film(5.0, None) + [_p("L2.dead_below", 3.0)], _chans())
    with pytest.raises(ValueError, match="non-negative"):
        evaluate_reflectivity(_film(-1.0, None), _chans())
    graded = [{"layer": 1, "positions": [0.0, 1.0]}]
    ps = [p for p in _film(5.0, None) if p["name"] != "L1.sld"] + [
        _p("L1.knot0.sld", 3e-6), _p("L1.knot1.sld", 5e-6)]
    with pytest.raises(ValueError, match="graded"):
        evaluate_reflectivity(ps, _chans(), graded=graded)


def test_dead_layers_past_the_layer_are_cut_to_it_and_the_result_says_so() -> None:
    """At the start they are refused; a fit that moves there (a free value, a tie) is held at
    the layer, the moment gone, and gets a warning (``refl_dead.dead_notes``)."""
    from quantized.calc.refl_dead import dead_notes
    from quantized.calc.refl_graded import model_stack
    from quantized.calc.refl_model import ReflParams

    ps = _film(400.0, 20.0)  # 420 A of dead layers in a 300 A layer
    stack = model_stack(ps, _chans(("+", "-")))
    params = ReflParams(ps)
    v = params.full(params.x0())
    (note,) = dead_notes(params, v, stack)
    assert "layer 1" in note and "do not fit" in note
    rows, msld, _ = stack.build_magnetic(params, v)
    assert float(rows[1:-1, 0].sum()) == pytest.approx(300.0)  # cut to the layer, together
    assert rows[2, 0] == 0.0 and msld[2] != 0.0  # the core has no thickness left
    ok = ReflParams(_film(100.0, 50.0))
    assert not dead_notes(ok, ok.full(ok.x0()), model_stack(_film(100.0, 50.0), _chans()))


def _slope_error(dead_below: float) -> float:
    ps = _film(15.0, dead_below, angle=35.0)
    for p in ps:
        if p["name"] == "L1.dead_below":
            p.update(vary=True, min=0.0, max=120.0)
        if p["name"] == "L1.thickness":
            p.update(vary=True, min=250.0, max=350.0)
    data = [{**c, "r": [0.3] * 40, "dr": [0.03] * 40} for c in _chans(n=40)]
    params, _, _, _, res, _ = residual_function(ps, data, "dr", None, None)
    x0 = params.x0()
    k = params.free.index(params.index["L1.dead_below"])
    e = np.zeros(x0.size)
    e[k] = 1.0
    x = x0.copy()
    if dead_below == 0.0:
        x[k] = 0.0
    small = (res(x + 1.5e-8 * e) - res(x)) / 1.5e-8
    big = (res(x + 1e-5 * e) - res(x)) / 1e-5
    return float(np.linalg.norm(small - big) / np.linalg.norm(big))


@pytest.mark.parametrize("dead_below", [0.0, 1e-3, 0.5, 30.0])
def test_the_slope_at_the_fit_step_is_clean_also_at_zero(dead_below: float) -> None:
    assert _slope_error(dead_below) < 1e-4


def test_dream_samples_a_dead_layer_and_draws_its_magnetic_band() -> None:
    pytest.importorskip("bumps")
    from quantized.calc.refl_dream import sample_reflectivity

    truth = _film(30.0, 20.0, angle=40.0)
    data = []
    for c in _chans(n=45):
        m = evaluate_reflectivity(truth, [c])["curves"][0]["model"]
        data.append({**c, "r": m, "dr": [0.03 * x + 1e-9 for x in m]})
    free = _film(22.0, 20.0, angle=40.0)
    for p in free:
        if p["name"] == "L1.dead_above":
            p.update(vary=True, min=0.0, max=80.0)
    out = sample_reflectivity(free, data, samples=1200, burn=20, pop=4, band_draws=24, seed=1)
    row = next(p for p in out["parameters"] if p["name"] == "L1.dead_above")
    lo, hi = row["interval95"]
    assert lo < 30.0 < hi and hi - lo < 10.0  # the dead layer the data were made with
    band = out["magnetic_bands"][0]
    z = np.asarray(band["z"], dtype=float)
    mag = np.array([np.nan if x is None else x for x in band["magnetic"]["median"]])
    at = lambda depth: float(mag[int(np.argmin(np.abs(z - depth)))])  # noqa: E731
    assert at(150.0) == pytest.approx(1.5e-6, rel=1e-3)  # the core
    assert at(8.0) < 0.01 * at(150.0)  # the dead layer under the surface: no moment
    assert at(298.0) < 0.01 * at(150.0)  # and the one above the substrate


def test_the_second_domain_has_the_dead_layers_of_the_first_stack() -> None:
    """``domain_ties`` ties every layer field, the dead ones included: a second domain with
    nothing of its own free is the same stack, so any share gives the single-domain curve."""
    from quantized.calc.refl_domain import domain_ties

    first = _film(20.0, 30.0, angle=40.0)
    both = first + domain_ties(first, free=(), share=0.37)
    assert any(p["name"] == "B.L1.dead_above" and p["tie"] == "L1.dead_above" for p in both)
    one = _curves(first, _chans())
    two = _curves(both, _chans())
    np.testing.assert_allclose(two, one, rtol=1e-9, atol=1e-12)
    # free its angle: the dead layers are still the first stack's (they are tied)
    turned = first + domain_ties(first, free=("mangle",), share=0.37, angle=100.0)
    assert not np.allclose(_curves(turned, _chans()), one, rtol=1e-3)


@pytest.mark.parametrize("under, warned", [(8.0, True), (3.0, False)])
def test_a_dead_layer_at_the_end_of_a_block_warns_when_the_roughnesses_differ(
        under: float, warned: bool) -> None:
    q = np.linspace(0.01, 0.2, 40)
    chans = [{"q": q.tolist(), "r": np.ones(40).tolist(), "dr": np.ones(40).tolist(), "spin": s}
             for s in ("+", "-")]
    values = {"L0.sld": 0.0, "L1.thickness": 30.0, "L1.sld": 4e-6, "L1.roughness": 3.0,
              "L2.thickness": 40.0, "L2.sld": 6e-6, "L2.roughness": 3.0, "L2.msld": 1e-6,
              "L2.dead_below": 5.0, "L3.sld": 2.07e-6, "L3.roughness": under}
    params: list[dict[str, Any]] = [{"name": n, "value": v} for n, v in values.items()]
    params[1] |= {"vary": True, "min": 20.0, "max": 40.0}
    out = fit_reflectivity(params, chans, repeats=[{"first": 1, "last": 2, "count": 4}])
    assert any("between repeats" in w for w in out["warnings"]) is warned

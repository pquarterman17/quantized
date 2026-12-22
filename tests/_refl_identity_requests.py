"""The requests of the identity test: 42 on features that existed before the several-data-set
work (plain, polarised, tilted and spin-flip, mixtures, several samples, graded layers, repeat
blocks) and 6 second domains, each from a fixed seed. The frozen answers of origin/main
(``golden/refl_identity_origin_main.json``) and the test build the same models from here."""

from __future__ import annotations

from typing import Any

import numpy as np

Request = tuple[str, list[dict[str, Any]], list[dict[str, Any]], str, Any, Any]
Q = np.linspace(0.01, 0.25, 60)


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": float(value), **kw}


def _stack(rng: np.random.Generator, n_film: int, *, mag: bool = False,
           vary: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    ps = [_p("L0.sld", 0.0)]
    for i in range(1, n_film + 1):
        ps += [_p(f"L{i}.thickness", rng.uniform(60, 300), vary=f"t{i}" in vary, min=10, max=600),
               _p(f"L{i}.sld", rng.uniform(1.5e-6, 6e-6), vary=f"s{i}" in vary, min=1e-7,
                  max=9e-6),
               _p(f"L{i}.roughness", rng.uniform(2, 8), vary=f"r{i}" in vary, min=0, max=20)]
        if mag:
            ps.append(_p(f"L{i}.msld", rng.uniform(0.5e-6, 2.5e-6), vary=f"m{i}" in vary, min=0,
                         max=5e-6))
    n = n_film + 1
    return [*ps, _p(f"L{n}.sld", 2.07e-6), _p(f"L{n}.roughness", 3.0)]


def _chan(rng: np.random.Generator, spin: str | None = None, **kw: Any) -> dict[str, Any]:
    r = np.exp(-Q * rng.uniform(8, 20)) + 1e-6
    return {"q": Q.tolist(), "r": r.tolist(), "dr": (0.05 * r).tolist(), "spin": spin, **kw}


def _glob(**kw: Any) -> list[dict[str, Any]]:
    return [_p("scale", 1.0, **kw), _p("background", 1e-7)]


def requests(moment: bool = True) -> list[Request]:
    rng = np.random.default_rng(7)
    out: list[Request] = []
    for k in range(8):  # plain curves, with and without resolution, both weightings
        res: dict[str, Any] = [{"resolution": 0.03}, {"dq": [0.002] * Q.size}, {}][k % 3]
        out.append((f"plain{k}", _stack(rng, 1 + k % 3, vary=("t1", "r1", "s1"))
                    + _glob(vary=k % 2 == 0, min=0.5, max=2.0), [_chan(rng, None, **res)],
                    "dr" if k < 6 else "log", None, None))
    for k in range(8):  # polarised, collinear, a scale of its own for the first
        extra = [_p("scale_p", 1.0)] if k % 2 else []
        out.append((f"polarised{k}", _stack(rng, 1 + k % 2, mag=True, vary=("t1", "m1"))
                    + _glob() + extra,
                    [_chan(rng, "+", scale="scale_p" if k % 2 else "scale"),
                     _chan(rng, "-", resolution=0.02)], "dr", None, None))
    for k in range(8):  # a tilted layer, and the spin-flip cross sections
        ps = _stack(rng, 1 + k % 2, mag=True, vary=("t1",))
        ps.append(_p("L1.mangle", rng.uniform(20, 160), vary=k % 2 == 0, min=0, max=180))
        spins = ["+", "-", "+-", "-+"][: 2 + k % 3]
        out.append((f"tilted{k}", ps + _glob(), [
            _chan(rng, s, **({"resolution": 0.02} if k % 3 == 0 else {})) for s in spins],
            "dr", None, None))
    for k in range(6):  # a mixture of two stacks
        a = _stack(rng, 1 + k % 2, vary=("t1",))
        b = [{**x, "name": "B." + x["name"]} for x in _stack(rng, 1)]
        share = _p("mix.fraction", 0.2 + 0.1 * k, vary=k % 2 == 0, min=0, max=1)
        out.append((f"mixture{k}", a + b + [share] + _glob(), [
            _chan(rng, None, **({"resolution": 0.02} if k % 2 else {}))], "dr", None, None))
    for k in range(6):  # several samples
        a = _stack(rng, 2, vary=("t1", "r1"))
        cells = [_p("S2.L1.thickness", 150 + 20 * k, vary=k % 2 == 0, min=50, max=400),
                 _p("S2.L2.sld", 4e-6)]
        out.append((f"samples{k}", a + cells + _glob()
                    + [_p("scale2", 1.0, vary=True, min=0.5, max=2.0)],
                    [_chan(rng), _chan(rng, stack="S2", scale="scale2")], "dr", None, None))
    for k in range(3):  # graded layers
        a = [x for x in _stack(rng, 2, vary=("t1",)) if x["name"] != "L1.sld"]
        a += [_p("L1.knot0.sld", 2e-6), _p("L1.knot1.sld", 3e-6, vary=True, min=1e-6, max=5e-6)]
        out.append((f"graded{k}", a + _glob(), [_chan(rng)], "dr",
                    [{"layer": 1, "method": "linear", "slices": 8}], None))
    for k in range(3):  # repeat blocks
        out.append((f"repeat{k}", _stack(rng, 3, vary=("t1",)) + _glob(), [_chan(rng)], "dr",
                    None, [{"first": 1, "last": 2, "count": 2 + k, "stack": "A"}]))
    if moment:  # a second domain as one factor and one angle (calc.refl_domain)
        from quantized.calc.refl_domain import moment_domain

        for k in range(6):
            a = _stack(rng, 1 + k % 2, mag=True, vary=("t1",)) + [_p("L1.mangle", 30.0 + 10 * k)]
            a += moment_domain(a, share=0.25, scale=0.6, angle=45.0)
            out.append((f"domain{k}", a + _glob(), [
                _chan(rng, s) for s in ("+", "-", "+-", "-+")], "dr", None, None))
    return out

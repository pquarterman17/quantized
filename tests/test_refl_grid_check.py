"""The post-fit check on a much finer averaging grid (``calc/refl_grid_check.py``).

The stack is invented: a 190 A barrier over a 2874 A cavity, found by a random search of stacks
thicker than 2000 A where the default averaging grid is off by 1.8 % of R at one point of a
400-point curve (the dense integral and the 4 times finer grid agree to 1e-4 there).
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_quad_grid import finer
from quantized.calc.reflectivity import parratt_refl

Q = np.linspace(0.006, 0.04, 400)
DQ = 1e-4 + Q * 0.02


def _model(layers: list[list[float]]) -> list[dict[str, Any]]:
    ps: list[dict[str, Any]] = [{"name": "L0.sld", "value": 0.0}]
    for i, (t, sld, isld, rough) in enumerate(layers, start=1):
        ps += [{"name": f"L{i}.thickness", "value": t}, {"name": f"L{i}.sld", "value": sld},
               {"name": f"L{i}.isld", "value": isld}, {"name": f"L{i}.roughness", "value": rough}]
    n = len(layers) + 1
    ps += [{"name": f"L{n}.sld", "value": 2.07e-6}, {"name": f"L{n}.roughness", "value": 3.1},
           {"name": "scale", "value": 1.0, "vary": True, "min": 0.5, "max": 1.5}]
    return ps


def _data(layers: list[list[float]], r: np.ndarray) -> list[dict[str, Any]]:
    return [{"q": Q.tolist(), "r": r.tolist(), "dr": (0.05 * r).tolist(), "dq": DQ.tolist()}]


def _stack(layers: list[list[float]]) -> np.ndarray:
    rows = [[0.0, 0.0, 0.0, 0.0], *layers, [0.0, 2.07e-6, 0.0, 3.1]]
    return np.array(rows, dtype=float)


BAD = [[190.2075689541, 7.6555e-06, 1e-09, 5.8237056736],
       [2873.9125063393, 1.18e-06, 1e-09, 7.3600012994]]
GOOD = [[300.0, 4.0e-06, 1e-09, 4.0]]


def test_the_default_grid_misses_here_and_the_finer_one_does_not() -> None:
    """The premise: the fixture really is a miss (the check is useless otherwise)."""
    lay = _stack([[t, s, -a, r] for t, s, a, r in BAD])
    default = parratt_refl(Q, lay, resolution=DQ)
    with finer(4.0):
        fine = parratt_refl(Q, lay, resolution=DQ)
    assert float(np.max(np.abs(default / fine - 1.0))) > 0.01


def test_a_fit_on_a_missed_stack_says_how_many_points_moved() -> None:
    lay = _stack([[t, s, -a, r] for t, s, a, r in BAD])
    with finer(32.0):
        truth = parratt_refl(Q, lay, resolution=DQ)
    out = fit_reflectivity(_model(BAD), _data(BAD, truth), max_nfev=30)
    (note,) = [w for w in out["warnings"] if "finer grid" in w]
    assert "4 times finer grid" in note and "error bars" in note and "Q = " in note
    moved = int(note.split("at ")[1].split(" point")[0])
    assert 5 <= moved <= 100  # the points around the dip, of 400


def test_an_ordinary_fit_has_no_such_warning() -> None:
    lay = _stack([[t, s, -a, r] for t, s, a, r in GOOD])
    truth = parratt_refl(Q, lay, resolution=DQ)
    out = fit_reflectivity(_model(GOOD), _data(GOOD, truth), max_nfev=30)
    assert not [w for w in out["warnings"] if "finer grid" in w]


def test_a_model_with_no_resolution_costs_nothing_and_says_nothing() -> None:
    lay = _stack([[t, s, -a, r] for t, s, a, r in BAD])
    truth = parratt_refl(Q, lay)
    data = [{"q": Q.tolist(), "r": truth.tolist(), "dr": (0.05 * truth).tolist()}]
    out = fit_reflectivity(_model(BAD), data, max_nfev=30)
    assert not [w for w in out["warnings"] if "finer grid" in w]


def test_the_finer_grid_is_a_scoped_setting() -> None:
    """Inside ``finer`` the grid is finer, outside it is as before (and the cached plan of one
    does not serve the other)."""
    lay = _stack([[t, s, -a, r] for t, s, a, r in BAD])
    before = parratt_refl(Q, lay, resolution=DQ)
    with finer(4.0):
        parratt_refl(Q, lay, resolution=DQ)
    np.testing.assert_array_equal(before, parratt_refl(Q, lay, resolution=DQ))


def test_the_spin_matrix_pool_computes_on_the_finer_grid_too() -> None:
    """Two data sets of a tilted film give two spin-matrix calls, run in a thread pool
    (``warm_sections``); a pool thread does not inherit the caller's setting, so the result of
    the pool under ``finer`` must be the serial one."""
    from quantized.calc.refl_fit import residual_function
    from quantized.calc.refl_outputs import channel_model
    from quantized.calc.refl_spin_model import warm_sections

    ps = [{"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 600.0},
          {"name": "L1.sld", "value": 3e-6}, {"name": "L1.roughness", "value": 4.0},
          {"name": "L1.msld", "value": 1.5e-6}, {"name": "L1.mangle", "value": 50.0},
          {"name": "L2.sld", "value": 2.07e-6}, {"name": "L2.roughness", "value": 3.0},
          {"name": "S2.L1.thickness", "value": 640.0}]
    q = Q[::8]
    chans = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [0.1] * q.size,
              "dq": (1e-4 + q * 0.02).tolist(), "spin": "+-", "stack": s} for s in ("S1", "S2")]
    params, ch, masks, stack, _res, _n = residual_function(ps, chans, "dr", None, None)
    v = params.full(params.x0())
    with finer(4.0):
        warm_sections(ch, masks, params, v, stack)  # the pool
        pooled = [channel_model(c, params, v, stack, m) for c, m in zip(ch, masks, strict=True)]
    fresh = residual_function(ps, chans, "dr", None, None)
    with finer(4.0):  # serial: one call at a time, nothing warmed
        serial = [channel_model(c, fresh[0], v, fresh[3], m)
                  for c, m in zip(fresh[1], fresh[2], strict=True)]
    for a, b in zip(pooled, serial, strict=True):
        np.testing.assert_allclose(a, b, rtol=1e-12)

"""The store of spin-matrix cross sections stays within its limit, whichever data set fills it."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc import refl_graded
from quantized.calc.refl_fit import residual_function
from quantized.calc.refl_section_cache import SectionCache


def _weight(key: tuple[Any, ...], value: np.ndarray) -> int:
    return value.nbytes + sum(len(p) for p in key if isinstance(p, bytes))


def test_the_count_is_what_is_held_and_the_oldest_go_first() -> None:
    c = SectionCache(limit=1000)
    for k in range(20):
        c.keep(("S1", k, bytes(100)), np.zeros(10))  # 180 bytes each
    assert len(c) == 5 and c.bytes == 900
    assert ("S1", 19, bytes(100)) in c and ("S1", 0, bytes(100)) not in c
    c.keep(("S1", 19, bytes(100)), np.zeros(10))  # stored again: counted once
    assert c.bytes == 900
    c.keep(("big",), np.zeros(1000))  # larger than the limit: kept alone, nothing else
    assert len(c) == 1 and c.bytes == 8000


def _three_fields() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    def p(name: str, value: float, vary: bool = False, lo: float | None = None,
          hi: float | None = None) -> dict[str, Any]:
        return {"name": name, "value": value, "vary": vary, "min": lo, "max": hi}

    pars = [p("L0.sld", 0.0), p("L1.thickness", 200.0, True, 150.0, 250.0), p("L1.sld", 8e-6),
            p("L1.roughness", 5.0), p("L1.msld", 2e-6, True, 0.0, 4e-6), p("L1.mangle", 30.0),
            p("L2.sld", 2e-6), p("L2.roughness", 3.0),
            p("S2.L1.msld", 1.5e-6, True, 0.0, 4e-6), p("S3.L1.msld", 1e-6, True, 0.0, 4e-6)]
    q = np.linspace(0.01, 0.12, 40)
    chans = [{"q": q.tolist(), "r": [1e-3] * 40, "dr": [1e-4] * 40, "spin": s,
              **({"stack": k} if k else {})}
             for k in (None, "S2", "S3") for s in ("+", "+-", "-+", "-")]
    return pars, chans


def test_every_data_set_counts_towards_one_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    limit = 60_000
    monkeypatch.setattr(refl_graded, "SectionCache", lambda: SectionCache(limit))
    pars, chans = _three_fields()
    params, _c, _m, stack, res, _n = residual_function(pars, chans, "dr", None, None)
    x = params.x0()
    for k in range(60):
        res(x + 1e-6 * k)
    held = stack.xs_cache
    assert held.bytes == sum(_weight(k, v) for k, v in held._items.items())
    assert limit / 2 < held.bytes <= limit
    assert {k[0] for k in held._items} == {"S1", "S2", "S3"}


def test_a_small_store_gives_the_same_curves(monkeypatch: pytest.MonkeyPatch) -> None:
    pars, chans = _three_fields()
    params, _c, _m, _s, res, _n = residual_function(pars, chans, "dr", None, None)
    x = params.x0()
    want = [res(x + 1e-3 * k) for k in range(4)]
    monkeypatch.setattr(refl_graded, "SectionCache", lambda: SectionCache(1))
    _p, _c, _m, _s, tiny, _n = residual_function(pars, chans, "dr", None, None)
    for k in range(4):
        assert np.array_equal(tiny(x + 1e-3 * k), want[k])

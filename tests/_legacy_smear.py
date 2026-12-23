"""The resolution smearing the app used until 2026-12-22: 21 fixed samples over +-5 sigma.

Frozen numbers that were taken with it (``golden/refl_identity_origin_main.json``) still test
what they were made to test, that the engines did not change, as long as they are computed the
same way; ``fixed_sample_smearing`` switches every engine back to it. The new default is judged
against a converged integral instead (``test_refl_quad.py``).
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pytest

import quantized.calc.refl_grad_model as _grad
import quantized.calc.refl_period as _period
import quantized.calc.refl_spinflip as _spinflip
import quantized.calc.reflectivity as _refl


@contextmanager
def fixed_sample_smearing() -> Iterator[None]:
    original: Callable[..., Any] = _refl.gaussian_smear

    def old(q: Any, resolution: Any, evaluate: Any, **kw: Any) -> Any:
        kw.pop("span", None)
        kw["smear_sigmas"] = _refl.SMEAR_SIGMAS
        return original(q, resolution, evaluate, **kw)

    patch = pytest.MonkeyPatch()
    try:
        for mod in (_refl, _period, _spinflip, _grad):
            patch.setattr(mod, "gaussian_smear", old)
        yield
    finally:
        patch.undo()

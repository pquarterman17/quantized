"""ORSO error columns declared ``value_is: FWHM``, stored as one standard deviation.

The ORSO specification gives an error column ``value_is: sigma`` (the default) or
``FWHM``. Every error column of the app (the +- bars, the fit weights) is one sigma,
so a Gaussian column written as FWHM is divided by ``2 sqrt(2 ln 2)`` on import and the
import message says so. A column without ``value_is`` is left as written (sigma by the
standard). A FWHM of a rectangular, triangular, uniform or Lorentzian distribution is not
the Gaussian one, so such a column is left as written and the message says it was not
converted. Pure ``io`` layer.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import numpy as np

__all__ = ["FWHM_PER_SIGMA", "fwhm_to_sigma"]

#: FWHM / sigma of a Gaussian: 2 sqrt(2 ln 2) = 2.3548200450309493
FWHM_PER_SIGMA = 2.0 * math.sqrt(2.0 * math.log(2.0))


def _word(value: Any) -> str:
    return "" if value is None else str(value).strip().lower()


def fwhm_to_sigma(
    matrix: np.ndarray, specs: Sequence[dict[str, Any]], labels: Sequence[str], data_set: str = "",
) -> tuple[list[str], list[str]]:
    """Divide, in place, each Gaussian ``value_is: FWHM`` error column of ``matrix`` by
    ``FWHM_PER_SIGMA``. Returns ``(converted column names, notes for the import message)``."""
    done: list[str] = []
    notes: list[str] = []
    where = f" (data set {data_set})" if data_set else ""
    for j, spec in enumerate(specs):
        if not spec.get("error_of") or _word(spec.get("value_is")) != "fwhm":
            continue
        dist = _word(spec.get("distribution")) or "gaussian"
        if dist != "gaussian":
            notes.append(
                f"{labels[j]}{where} is a {dist} FWHM; it is shown as written, not as one sigma"
            )
            continue
        matrix[:, j] = matrix[:, j] / FWHM_PER_SIGMA
        done.append(labels[j])
        notes.append(
            f"{labels[j]}{where} was declared FWHM; divided by 2*sqrt(2*ln 2) = "
            f"{FWHM_PER_SIGMA:.6f} to one sigma"
        )
    return done, notes

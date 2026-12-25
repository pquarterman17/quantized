"""``quantized.api.fit_model``: the app's fit of a built-in model, from code.

The function lives in :mod:`quantized.calc.fit_model_run`, which Compare models
uses too.
"""

from __future__ import annotations

from quantized.calc.fit_model_run import fit_model

__all__ = ["fit_model"]

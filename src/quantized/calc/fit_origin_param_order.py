"""Where Origin's parameter order meets the registry's, for the functions that differ.

Pure calc layer. The registry lists each Origin function's parameters in
Origin's order, with one exception: ``Sine`` is registered as ``(xc, w, A, y0)``
while Origin's own order is ``(y0, xc, w, A)``.

The registry order is NOT changed, because it is persisted by position: a saved
fit's ``params`` / ``p0`` / ``lower`` / ``upper`` / ``fixed`` lists, the typed
Pipeline step that replays it, the exported script's start values, and the
worksheet formulas that read ``fit("Sine").p0`` and the transcription in
``frontend/src/lib/derivedFitModels.ts`` (``p3 + p2*sin(pi*(x - p0)/p1)``) all
index it. Reordering would silently turn a saved ``y0`` into a ``xc``.

Anything that carries values in ORIGIN's order (an imported fit's parameter
table, a value copied from an Origin report) crosses into the registry through
:func:`registry_values_from_origin`; the reverse is
:func:`origin_values_from_registry`. Both are by NAME, so a mismatch in the
names or the length is refused rather than guessed.
"""

from __future__ import annotations

from collections.abc import Sequence

from .fit_models import FIT_MODELS

__all__ = ["ORIGIN_PARAM_ORDER", "origin_values_from_registry", "registry_values_from_origin"]

# Registry name -> Origin's parameter order, only where the two differ.
ORIGIN_PARAM_ORDER: dict[str, tuple[str, ...]] = {
    "Sine": ("y0", "xc", "w", "A"),
}


def _permutation(name: str) -> tuple[list[str], list[str]]:
    if name not in FIT_MODELS:
        raise ValueError(f"unknown model: {name}")
    registry = [str(n) for n in FIT_MODELS[name]["paramNames"]]
    origin = list(ORIGIN_PARAM_ORDER.get(name, registry))
    if sorted(origin) != sorted(registry):
        raise ValueError(f"{name}: Origin's parameter names {origin} do not match {registry}")
    return registry, origin


def _reorder(
    name: str, values: Sequence[float], src: list[str], dst: list[str]
) -> list[float]:
    if len(values) != len(src):
        raise ValueError(f"{name}: expected {len(src)} parameter values, got {len(values)}")
    by_name = dict(zip(src, values, strict=True))
    return [float(by_name[n]) for n in dst]


def registry_values_from_origin(name: str, values: Sequence[float]) -> list[float]:
    """Values given in Origin's parameter order, in the registry's order."""
    registry, origin = _permutation(name)
    return _reorder(name, values, origin, registry)


def origin_values_from_registry(name: str, values: Sequence[float]) -> list[float]:
    """Values in the registry's parameter order, in Origin's order."""
    registry, origin = _permutation(name)
    return _reorder(name, values, registry, origin)

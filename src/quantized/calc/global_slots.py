"""The super-parameter layout of ``calc.global_curve_fit``: which parameter each
dataset shares, which slot it is in, and what the slot is called.

Pure calc layer, split out of the fitter for the module ceiling.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["held_slots", "per_dataset_vectors", "share_groups", "slot_layout", "slot_names"]

# ASCII Greek-letter name aliases (port of globalCurveFit greekAliases).
_GREEK = {
    "sigma": "σ",
    "mu": "μ",
    "gamma": "γ",
    "eta": "η",
    "tau": "τ",
    "lambda": "λ",
    "alpha": "α",
    "beta": "β",
    "phi": "φ",
    "theta": "θ",
    "omega": "ω",
    "pi": "π",
    "delta": "δ",
    "epsilon": "ε",
    "kappa": "κ",
    "rho": "ρ",
    "chi": "χ",
    "psi": "ψ",
    "nu": "ν",
    "xi": "ξ",
}


def _greek_aliases(name: str) -> list[str]:
    out: list[str] = []
    low = name.lower()
    for ascii_name, glyph in _GREEK.items():
        if low == ascii_name:
            out.append(glyph)
        elif name == glyph:
            out.append(ascii_name)
    return out


def _resolve_param(name: str, param_names: Sequence[str]) -> int:
    if name in param_names:
        return list(param_names).index(name)
    for alias in _greek_aliases(name):
        if alias in param_names:
            return list(param_names).index(alias)
    raise ValueError(f'parameter "{name}" not found in model param names')


def share_groups(
    constraints: Sequence[dict[str, Any]] | None, param_names: Sequence[str], k: int
) -> list[dict[str, Any]]:
    """Resolve ``constraints`` to sharing groups ``{"param_idx", "param_name",
    "datasets"}`` (sorted, 0-based). Raises ``ValueError`` on an unknown
    parameter or an out-of-range dataset index; a group of fewer than two
    datasets shares nothing and is dropped (as in MATLAB)."""
    sharing: list[dict[str, Any]] = []
    for c in constraints or []:
        p_idx = _resolve_param(str(c["param_name"]), param_names)
        ds_list = sorted({int(d) for d in c["datasets"]})
        if any(d < 0 or d >= k for d in ds_list):
            raise ValueError(f"constraint dataset indices must be in [0, {k - 1}]")
        if len(ds_list) < 2:
            continue  # only meaningful when 2+ datasets share
        sharing.append(
            {"param_idx": p_idx, "param_name": str(c["param_name"]), "datasets": ds_list}
        )
    return sharing


def per_dataset_vectors(
    arg: Sequence[Any] | None, k: int, p: int, default: NDArray[np.float64]
) -> list[NDArray[np.float64]]:
    """Normalise a per-dataset vector argument: None -> default broadcast; a single
    length-P vector -> broadcast; a list of K vectors -> as-is."""
    if arg is None:
        return [default.copy() for _ in range(k)]
    arr = np.asarray(arg, dtype=float)
    if arr.ndim == 1:  # single vector broadcasts to all datasets
        return [arr.astype(float).copy() for _ in range(k)]
    if arr.shape[0] != k:
        raise ValueError(f"expected {k} per-dataset vectors, got {arr.shape[0]}")
    return [np.asarray(arr[i], dtype=float) for i in range(k)]


def slot_layout(
    sharing: Sequence[dict[str, Any]], k: int, p: int
) -> tuple[NDArray[np.bool_], NDArray[np.int_], int]:
    """Super-parameter layout: ``(is_shared, super_idx, n_super)``. Shared
    groups take slots ``0..G-1``; every other (dataset, parameter) pair gets
    its own slot after them, dataset-major."""
    is_shared = np.zeros((k, p), dtype=bool)
    super_idx = np.zeros((k, p), dtype=int)
    for g, grp in enumerate(sharing):
        for ki in grp["datasets"]:
            is_shared[ki, grp["param_idx"]] = True
            super_idx[ki, grp["param_idx"]] = g  # shared slots take positions 0..G-1
    nxt = len(sharing)
    for ki in range(k):
        for pi in range(p):
            if not is_shared[ki, pi]:
                super_idx[ki, pi] = nxt
                nxt += 1
    return is_shared, super_idx, nxt


def slot_names(param_names: Sequence[str], super_idx: NDArray[np.int_], n_super: int) -> list[str]:
    """A name per super-parameter slot: the parameter's, with its data set for a
    local one."""
    names = [""] * n_super
    for s in range(n_super):
        rows, cols = np.nonzero(super_idx == s)
        names[s] = str(param_names[int(cols[0])])
        if rows.size == 1 and super_idx.shape[0] > 1:
            names[s] += f" (data set {int(rows[0]) + 1})"
    return names


def held_slots(
    fixed: Sequence[Any] | None, k: int, p: int, super_idx: NDArray[np.int_], n_super: int
) -> NDArray[np.bool_]:
    """Per-super-slot held flags from a broadcast or per-dataset ``fixed``.

    A shared slot must be held in every dataset that shares it or in none:
    holding it in one member only has no single meaning, so it is refused.
    """
    held = np.zeros(n_super, dtype=bool)
    if fixed is None:
        return held
    arr = np.asarray(fixed, dtype=bool)
    rows = np.broadcast_to(arr, (k, p)) if arr.ndim == 1 else arr
    if rows.shape != (k, p):
        raise ValueError(f"fixed must be {p} flags or {k} vectors of {p} flags")
    votes: dict[int, set[bool]] = {}
    for ki in range(k):
        for pi in range(p):
            votes.setdefault(int(super_idx[ki, pi]), set()).add(bool(rows[ki, pi]))
    for s, v in votes.items():
        if len(v) > 1:
            raise ValueError("a shared parameter must be held in all of its datasets or in none")
        held[s] = v.pop()
    return held

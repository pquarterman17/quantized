r"""Checks for the drift of a repeat block (``calc.refl_repeat``): what is refused, and why.

Pure calc layer. A block's periods may change from the first to the last
(``repeat{k}.thickness_drift``, ``repeat{k}.roughness_drift``; the arithmetic is in
``calc.refl_period``). The mean period is the one the layer table lists, so with ``n`` periods
the first and the last differ from it by half the drift:

* a thickness drift ``d`` makes the outer periods ``1 -/+ d/2`` of the mean thickness, so
  ``|d|`` must be below 2 (at 2 the first or last period would have no thickness);
* a roughness drift ``s`` (Angstrom) makes the outer periods' roughness ``sigma -/+ s/2``, so
  every layer of the block needs a roughness of at least ``|s|/2``.

Refusals, before the fit starts: a thickness drift whose value or bounds reach +-2; a
roughness drift (start value) larger than the layers can take; a graded layer in a block with a
roughness drift (its slabs' own interfaces are sharp by construction). The roughness drift and
the layers' roughness may both move in a fit, so a point where a period would get a negative
roughness is not refused up front: the engine clips that roughness at 0
(``calc.refl_period.drift_periods``) and :func:`drift_notes` says so in the fit's warnings.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable, Sequence
from typing import Any

from quantized.calc.refl_model import has_expr

__all__ = ["MAX_THICKNESS_DRIFT", "block_param", "check_drift_model", "check_drift_value",
           "check_row_drift", "drift_notes", "value_range"]

MAX_THICKNESS_DRIFT = 2.0
_BLOCK_PARAM = re.compile(
    r"^(B\.)?repeat([1-9][0-9]*)\.(top_roughness|thickness_drift|roughness_drift)$", re.ASCII)


def block_param(name: str) -> tuple[bool, int, str] | None:
    """``(second stack?, 0-based block index, "top_roughness" | "thickness_drift" |
    "roughness_drift")`` for a per-block parameter name, else None."""
    m = _BLOCK_PARAM.match(name)
    return (m.group(1) is not None, int(m.group(2)) - 1, m.group(3)) if m else None


def value_range(p: dict[str, Any]) -> tuple[float, float]:
    """The values a parameter can take in a fit: its bounds when it varies by itself, else
    its start value."""
    v = float(p["value"])
    if bool(p.get("vary")) and p.get("tie") in (None, "") and not has_expr(p):
        lo, hi = p.get("min"), p.get("max")
        return (v if lo is None else float(lo), v if hi is None else float(hi))
    return v, v


def check_drift_value(p: dict[str, Any], kind: str) -> None:
    """Refuse a drift that is not a finite number, or a thickness drift that could reach
    +-2 (a period with no thickness)."""
    name = str(p["name"])
    lo, hi = value_range(p)
    lo, hi = min(lo, hi), max(lo, hi)
    if not (math.isfinite(lo) and math.isfinite(hi)):
        raise ValueError(f"{name} must be a finite number")
    if kind == "thickness_drift" and (hi >= MAX_THICKNESS_DRIFT or lo <= -MAX_THICKNESS_DRIFT):
        raise ValueError(
            f"{name} must stay between -2 and 2 (a thickness drift of 2 would take the first "
            "or last period to no thickness at all); tighten its bounds or its value")


def check_drift_model(
    block_params: Sequence[dict[str, Any]],
    first: Sequence[Any],
    second: Sequence[Any],
    parameters: Iterable[dict[str, Any]],
    second_parameters: Iterable[dict[str, Any]],
    graded: Iterable[int] = (),
    samples: dict[str, list[dict[str, Any]]] | None = None,
) -> None:
    """Refuse a roughness drift the layers cannot take at the start values: some layer's
    roughness below half the drift, or a graded layer in the block.

    ``parameters`` are the first stack's layer parameters, ``second_parameters`` the second
    stack's under their plain names (``L1.roughness``); ``first`` / ``second`` the blocks
    (``first`` and ``last`` layer numbers); ``samples`` the other samples' own cells."""
    graded = set(graded)
    stacks: dict[bool, list[tuple[str, dict[str, dict[str, Any]]]]] = {
        False: [("", {str(p["name"]): p for p in parameters})],
        True: [("", {str(p["name"]): p for p in second_parameters})],
    }
    for sid, own in (samples or {}).items():
        stacks[False].append((sid, {str(c["name"])[len(sid) + 1:]: c for c in own}))
    for p in block_params:
        which = block_param(str(p["name"]))
        if which is None or which[2] != "roughness_drift":
            continue
        is_second, k, _ = which
        block = (second if is_second else first)[k]
        half = abs(float(p["value"])) / 2.0
        if half == 0.0:
            continue
        for layer in range(block.first, block.last + 1):
            if not is_second and layer in graded:
                raise ValueError(
                    f"{p['name']}: layer {layer} is graded, and a graded layer cannot take a "
                    "roughness drift; fix the drift at 0 or leave the layer out of the block")
            for sid, cells in stacks[is_second]:
                spec = cells.get(f"L{layer}.roughness")
                if spec is None and sid:
                    continue  # a sample without its own cell follows the first
                floor = 0.0 if spec is None else float(spec["value"])
                if floor < half:
                    where = f"layer {layer}" + (f" of sample {sid}" if sid else "")
                    raise ValueError(
                        f"{p['name']}: the roughness of {where} must be at least half the "
                        f"roughness drift ({half:g} A) so no period gets a negative "
                        "roughness; raise its roughness or reduce the drift")


def check_row_drift(rows: Sequence[Sequence[float]], blocks: Sequence[Sequence[Any]]) -> None:
    """:func:`check_drift_model`'s roughness rule for a plain layer array
    (``calc.refl_repeat.raw_blocks``): every row of a drifting block needs a roughness of at
    least half the drift. A block written once does not drift."""
    for b in blocks:
        if len(b) < 6 or b[2] < 2 or not b[5]:
            continue
        half = abs(float(b[5])) / 2.0
        for i in range(b[0], b[1] + 1):
            if float(rows[i][3]) < half:
                raise ValueError(
                    f"the roughness of layer {i} must be at least half the roughness drift "
                    f"({half:g} A) so no period gets a negative roughness; raise its roughness "
                    "or reduce the drift")


def drift_notes(compacts: Iterable[tuple[str, Any, Sequence[Any]]]) -> list[str]:
    """Warnings for a fitted point where a drift was clipped: ``compacts`` are
    ``(label, rows, blocks)`` of each stack (``ReflStack.compact``). Empty when nothing was."""
    notes: list[str] = []
    for label, rows, blocks in compacts:
        for k, b in enumerate(blocks):
            if len(b) < 6 or (b[4] == 0.0 and b[5] == 0.0):
                continue
            first, last = b[0], b[1]
            who = f"{label}repeat{k + 1}"
            low = min(float(rows[first:last + 1, 3].min()), math.inf)
            if abs(float(b[5])) / 2.0 > low:
                notes.append(f"{who}.roughness_drift: the roughness of a layer in the first or "
                             "last period would be negative, so it was held at 0; narrow the "
                             "drift or raise the layers' roughness")
            if abs(float(b[4])) >= MAX_THICKNESS_DRIFT:
                notes.append(f"{who}.thickness_drift: the first or last period would have no "
                             "thickness, so it was held at 0; narrow the drift")
    return notes

r"""Repeat blocks: a stack of layers that occurs ``count`` times (a superlattice).

Pure calc layer, used by :func:`quantized.calc.refl_graded.model_stack` (which owns the
rows an engine sees) and :mod:`quantized.calc.refl_mixture`. A repeat block is declared next
to the model, like a graded layer, as ``{"first": 1, "last": 2, "count": 20}``: layers
``first..last`` (film layers only, never the incident medium or the substrate) are written
``count`` times in a row, top to bottom. The parameters stay ONE per listed layer
(``L1.thickness``, ``L2.thickness``, ...), so a 20-period bilayer has one thickness and one
roughness per layer and a fit moves every period together.

Roughness. A layer's ``roughness`` is the interface ABOVE it (``calc.refl_model``). In a
block of layers ``L1, L2`` the first layer's roughness is therefore the interface above the
whole block AND the interface between one period's ``L2`` and the next period's ``L1``;
``L2.roughness`` is the interface inside each period. A separate value for the outermost
interface (the top of the block) is an optional parameter ``repeat{k}.top_roughness``
(``k`` = 1 for the first block of a stack); without it the top uses ``L{first}.roughness``.
Mapping to refl1d: its ``Slab.interface`` is the roughness of the TOP of the slab, which is
this module's ``roughness`` of the same layer, and ``Repeat(stack, n, interface=x)`` replaces
the top interface of the repeated block's topmost slab, which is ``repeat{k}.top_roughness``;
refl1d's default (``stack[-1].interface``) is this module's default.

Drift (optional, ``calc.refl_drift``): a block's periods may differ. Two more parameters per
block, ``repeat{k}.thickness_drift`` and ``repeat{k}.roughness_drift``, make every thickness
and every roughness change linearly from the block's first period (the top of the table's
rows, the surface side) to its last, centred so the MEAN period is the one the layer table
lists. Absent or 0 is exactly the identical-period block.

``count`` is an integer from 1 to :data:`MAX_COUNT`; a block of 1 is the layers written once
(and changes nothing unless the top roughness is given). Blocks may not overlap, which
also refuses nesting. A block of the second stack of a mixture names ``"stack": "B"`` and
its top roughness is ``B.repeat{k}.top_roughness``. The count is the same for every sample
of a joint fit (the samples share their layer rows).
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from quantized.calc.refl_drift import check_drift_value
from quantized.calc.refl_model import has_expr
from quantized.calc.refl_period import RowBlock

__all__ = [
    "MAX_BLOCKS",
    "MAX_COUNT",
    "RepeatBlock",
    "row_blocks",
    "engine_row_count",
    "block_param",
    "drift_name",
    "is_block_name",
    "is_top_name",
    "check_tops",
    "parse_blocks",
    "raw_blocks",
    "split_blocks",
    "split_tops",
    "top_name",
]

MAX_COUNT = 500
MAX_BLOCKS = 8
_TOP = re.compile(r"^(B\.)?repeat([1-9][0-9]*)\.top_roughness$", re.ASCII)
_BLOCK_PARAM = re.compile(
    r"^(B\.)?repeat([1-9][0-9]*)\.(top_roughness|thickness_drift|roughness_drift)$", re.ASCII)


@dataclass(frozen=True)
class RepeatBlock:
    """Layers ``first..last`` (inclusive) repeated ``count`` times."""

    first: int
    last: int
    count: int
    second: bool = False  # the block belongs to the second stack of a mixture

    @property
    def size(self) -> int:
        return self.last - self.first + 1


def top_name(index: int, second: bool = False) -> str:
    """The parameter holding the top roughness of the ``index``-th block (0-based)."""
    return f"{'B.' if second else ''}repeat{index + 1}.top_roughness"


def drift_name(index: int, kind: str, second: bool = False) -> str:
    """The parameter holding a block's ``thickness`` or ``roughness`` drift."""
    return f"{'B.' if second else ''}repeat{index + 1}.{kind}_drift"


def is_top_name(name: str) -> bool:
    return _TOP.match(name) is not None


def is_block_name(name: str) -> bool:
    """Any per-block parameter: the top roughness or one of the two drifts."""
    return _BLOCK_PARAM.match(name) is not None


def block_param(name: str) -> tuple[bool, int, str] | None:
    """``(second stack?, 0-based block index, "top_roughness" | "thickness_drift" |
    "roughness_drift")`` for a per-block parameter name, else None."""
    m = _BLOCK_PARAM.match(name)
    return (m.group(1) is not None, int(m.group(2)) - 1, m.group(3)) if m else None


def top_index(name: str) -> tuple[bool, int] | None:
    """``(second stack?, 0-based block index)`` for a top-roughness name, else None."""
    m = _TOP.match(name)
    return (m.group(1) is not None, int(m.group(2)) - 1) if m else None


def _int(value: Any, what: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int | np.integer):
        raise ValueError(f"{what} must be a whole number")
    return int(value)


def parse_blocks(
    specs: Sequence[dict[str, Any]] | None, n_layers: int, *, second: bool = False,
    label: str = "",
) -> tuple[RepeatBlock, ...]:
    """Validate the blocks of one stack (``n_layers`` rows) and return them in the order given.

    Raises ``ValueError`` with a plain message for a block that cannot mean what it says."""
    blocks: list[RepeatBlock] = []
    for k, spec in enumerate(specs or ()):
        who = f"{label}repeat block {k + 1}"
        first = _int(spec.get("first"), f"{who}: first")
        last = _int(spec.get("last"), f"{who}: last")
        count = _int(spec.get("count"), f"{who}: count")
        if not 1 <= count <= MAX_COUNT:
            raise ValueError(f"{who}: count must be a whole number from 1 to {MAX_COUNT}")
        if not 1 <= first <= last <= n_layers - 2:
            raise ValueError(
                f"{who}: layers {first} to {last} are not film layers; a block can only "
                f"repeat layers 1 to {n_layers - 2}, not the incident medium (layer 0) or the "
                f"substrate (layer {n_layers - 1})")
        blocks.append(RepeatBlock(first, last, count, second))
    if len(blocks) > MAX_BLOCKS:
        raise ValueError(f"{label}at most {MAX_BLOCKS} repeat blocks are allowed")
    for a in range(len(blocks)):
        for b in range(a + 1, len(blocks)):
            x, y = blocks[a], blocks[b]
            if x.first <= y.last and y.first <= x.last:
                raise ValueError(
                    f"{label}repeat blocks {a + 1} (layers {x.first} to {x.last}) and {b + 1} "
                    f"(layers {y.first} to {y.last}) overlap; blocks cannot be nested or share "
                    "a layer")
    return tuple(blocks)


def engine_row_count(rows_per_layer: Sequence[int], blocks: Sequence[RepeatBlock]) -> int:
    """Engine rows of the expanded stack, given the rows each listed layer contributes
    (1 for a plain layer, the slab count for a graded one)."""
    total = sum(rows_per_layer)
    for b in blocks:
        total += (b.count - 1) * sum(rows_per_layer[b.first:b.last + 1])
    return int(total)


def row_blocks(
    sizes: Sequence[int], blocks: Sequence[RepeatBlock], tops: Sequence[float | None] = (),
    drifts: Sequence[tuple[float, float]] = (),
) -> list[RowBlock]:
    """The blocks in ENGINE ROW indices (``calc.refl_period``), given the rows each listed
    layer contributes (``sizes``: 1, or a graded layer's slab count). ``tops[k]`` is the top
    roughness of ``blocks[k]`` or None; ``drifts[k]`` its ``(thickness, roughness)`` drift."""
    offset = np.concatenate([[0], np.cumsum(sizes)]).astype(int)
    out: list[RowBlock] = []
    for k, b in enumerate(blocks):
        row = (int(offset[b.first]), int(offset[b.last + 1] - 1), b.count,
               tops[k] if k < len(tops) else None)
        d = drifts[k] if k < len(drifts) else (0.0, 0.0)
        out.append(row if d == (0.0, 0.0) else (*row, *d))
    return out


def raw_blocks(specs: Sequence[dict[str, Any]] | None, n_layers: int) -> list[RowBlock]:
    """Blocks of a plain ``(n_layers, 4)`` layer array (the simulate and SLD-profile routes),
    in row indices. A spec may carry ``top_roughness`` for the block's outermost interface."""
    specs = list(specs or ())
    blocks = parse_blocks(specs, n_layers)
    tops = [None if s.get("top_roughness") is None else float(s["top_roughness"])
            for s in specs]
    for t in tops:
        if t is not None and t < 0:
            raise ValueError("a block's top roughness must be non-negative")
    drifts = [(float(s.get("thickness_drift") or 0.0), float(s.get("roughness_drift") or 0.0))
              for s in specs]
    return row_blocks([1] * n_layers, blocks, tops, drifts)


def split_tops(
    parameters: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Take the per-block parameters (top roughness, the two drifts) out of the list:
    ``(the rest, the block ones)``. They are checked by :func:`check_tops` once the blocks
    are known."""
    tops = [p for p in parameters if is_block_name(str(p["name"]))]
    rest = [p for p in parameters if not is_block_name(str(p["name"]))]
    return rest, tops


def split_blocks(
    specs: Sequence[dict[str, Any]] | None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split the declared blocks into those of the first and the second stack."""
    first, second = [], []
    for spec in specs or ():
        which = spec.get("stack")
        if which in (None, "", "A"):
            first.append(spec)
        elif which == "B":
            second.append(spec)
        else:
            raise ValueError("a repeat block's stack must be A (the default) or B (the second "
                             "stack of a mixture)")
    return first, second


def check_tops(
    tops: Sequence[dict[str, Any]], first: Sequence[RepeatBlock], second: Sequence[RepeatBlock]
) -> None:
    """Refuse a block parameter that belongs to no block, a top roughness that cannot be a
    roughness, and a drift value or bound that cannot be one (``calc.refl_drift``)."""
    for p in tops:
        name = str(p["name"])
        which = block_param(name)
        assert which is not None
        is_second, k, kind = which
        blocks = second if is_second else first
        if k >= len(blocks):
            raise ValueError(f"{name}: there is no repeat block {k + 1}"
                             + (" in the second stack" if is_second else ""))
        if kind != "top_roughness":
            check_drift_value(p, kind)
            continue
        varies = bool(p.get("vary")) and p.get("tie") in (None, "") and not has_expr(p)
        lo = p.get("min")
        if (float(p["value"]) < 0 and not has_expr(p)) or (
                varies and lo is not None and float(lo) < 0):
            raise ValueError(f"{name} must be non-negative (value and min)")

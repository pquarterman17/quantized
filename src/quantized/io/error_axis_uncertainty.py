"""Short sigma spellings the label classifier leaves alone: ``sy`` / ``σy`` (Y)
and ``sx`` / ``σx`` (X); ``sigma_y`` is the classifier's own.

A bare ``dx`` / ``dy`` is NOT here: it is often a derivative or difference
column (dM/dH), so it stays data unless the delta flag asks. A sigma name is
still not read on the name alone: the column must IMMEDIATELY FOLLOW a plain
value column (a Y column) that is not itself an error or one of these. A file
with nothing before it (``x, sy``: the channels here exclude X) keeps it as
data. FAIL CLOSED.

Mirrors ``frontend/src/lib/errorAxisUncertainty.ts``; keep the two in step.
Pure ``io`` layer.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Literal

from quantized.io.error_label_candidates import flat_norm

__all__ = ["axis_uncertainty_bindings"]

_AXIS: dict[str, Literal["x", "y"]] = {"sx": "x", "σx": "x", "sy": "y", "σy": "y"}


def axis_uncertainty_bindings(
    labels: Sequence[str], is_error: Sequence[bool]
) -> list[tuple[int, int, Literal["x", "y"]]]:
    """``(channel, target, axis)`` for each short-spelled sigma column;
    ``is_error[i]`` = the classifier already reads column ``i`` as one."""
    out: list[tuple[int, int, Literal["x", "y"]]] = []

    def axis_of(i: int) -> Literal["x", "y"] | None:
        return _AXIS.get(flat_norm(labels[i]))

    for ch in range(1, len(labels)):
        axis = None if is_error[ch] else axis_of(ch)
        if axis is None or is_error[ch - 1] or axis_of(ch - 1) is not None:
            continue
        out.append((ch, -1 if axis == "x" else ch - 1, axis))
    return out

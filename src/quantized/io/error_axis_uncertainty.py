"""Short uncertainty spellings the label classifier leaves alone: ``sy`` /
``dy`` / ``σy`` (Y) and ``sx`` / ``dx`` / ``σx`` (X).

Bare ``dx`` / ``dy`` is as likely a displacement as an uncertainty, ``sy`` a
name of its own, so none is read on the name alone: the column must
IMMEDIATELY FOLLOW a plain value column (a Y column) that is not itself an
error or one of these. A file with nothing before it (``x, dy``: the channels
here exclude X) keeps it as data, and so does a displacement table (two or
more of dx / dy / dz: a vector's components, never uncertainties). FAIL CLOSED.

Mirrors ``frontend/src/lib/errorAxisUncertainty.ts``; keep the two in step
(parity corpus: ``tests/fixtures/error_labels``). Pure ``io`` layer.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Literal

from quantized.io.error_label_candidates import flat_norm

__all__ = ["axis_uncertainty_bindings"]

_AXIS: dict[str, Literal["x", "y"]] = {
    "sx": "x", "dx": "x", "σx": "x", "sy": "y", "dy": "y", "σy": "y",
}


def axis_uncertainty_bindings(
    labels: Sequence[str], is_error: Sequence[bool]
) -> list[tuple[int, int, Literal["x", "y"]]]:
    """``(channel, target, axis)`` for each short-spelled uncertainty column;
    ``is_error[i]`` = the classifier already reads column ``i`` as one."""
    out: list[tuple[int, int, Literal["x", "y"]]] = []
    displacement = sum(flat_norm(lbl) in ("dx", "dy", "dz") for lbl in labels) >= 2

    def axis_of(i: int) -> Literal["x", "y"] | None:
        return _AXIS.get(flat_norm(labels[i]))

    for ch in range(1, len(labels)):
        axis = None if is_error[ch] else axis_of(ch)
        if axis is None or is_error[ch - 1] or axis_of(ch - 1) is not None:
            continue
        if displacement and flat_norm(labels[ch]).startswith("d"):
            continue
        out.append((ch, -1 if axis == "x" else ch - 1, axis))
    return out

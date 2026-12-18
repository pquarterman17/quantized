"""``sy`` / ``dy`` / ``sx`` / ``dx`` read as uncertainties only straight after a value
column (mirrors frontend/src/lib/errorAxisUncertainty.test.ts)."""

from __future__ import annotations

import pytest

from quantized.io.error_inference import infer_error_bindings_from_labels


def _b(labels: list[str]) -> list[tuple[int, int, str]]:
    return [(e.channel, e.target, e.axis) for e in infer_error_bindings_from_labels(labels)]


@pytest.mark.parametrize(
    ("labels", "expected"),
    [
        (["M", "sy"], [(1, 0, "y")]),
        (["R", "T", "dy"], [(2, 1, "y")]),
        (["M", "σy"], [(1, 0, "y")]),
        (["M", "sx"], [(1, -1, "x")]),
        (["M", "dx"], [(1, -1, "x")]),
        (["dy"], []),  # x, dy: nothing before it
        (["sy"], []),
        (["x", "y", "z", "dx", "dy", "dz"], []),  # a displacement table
        (["M", "sx", "sy"], [(1, -1, "x")]),  # sy follows an uncertainty, not a Y column
        (["M", "M_err", "sy"], [(1, 0, "y")]),
        (["R", "dR"], [(1, 0, "y")]),
        (["M", "sigma_y"], [(1, 0, "y")]),
    ],
)
def test_short_uncertainty_spellings(
    labels: list[str], expected: list[tuple[int, int, str]]
) -> None:
    assert _b(labels) == expected

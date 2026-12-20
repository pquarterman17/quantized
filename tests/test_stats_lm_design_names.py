"""The name of a centred continuous factor in a model term (``calc.stats_lm_design``)."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from quantized.calc.stats_lm_design import CONTINUOUS, _part_names


@pytest.mark.parametrize(
    ("mean", "name"), [(4.8663, "(x-4.8663)"), (-0.993133, "(x+0.993133)"), (0.0, "(x-0)")]
)
def test_a_negative_mean_is_added_not_subtracted_twice(mean: float, name: str) -> None:
    spec = SimpleNamespace(factor=lambda _n: SimpleNamespace(kind=CONTINUOUS, mean=mean))
    assert _part_names(spec, "x", True) == [name]

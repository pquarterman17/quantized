"""The exported script's input check (``qz.check_input``)."""

from __future__ import annotations

import numpy as np
import pytest

import quantized.api as qz
from quantized.datastruct import DataStruct

EXPECTS = {
    "columns": [{"name": "M", "unit": "emu", "required": True}],
    "metadata": [],
    "fullWidth": True,
}


def _data(*labels: str, unit: str = "emu") -> DataStruct:
    n = len(labels)
    return DataStruct.create(
        np.arange(3.0), np.ones((3, n)), labels=list(labels), units=[unit] * n
    )


def test_a_matching_file_passes_at_the_recorded_width() -> None:
    with pytest.warns(UserWarning, match="left out"):
        assert qz.check_input(_data("M", "extra"), EXPECTS).labels == ("M",)


@pytest.mark.parametrize(("data", "why"), [(_data("T"), "needs M"), (_data("M", unit="K"), "K")])
def test_a_missing_column_or_another_unit_is_refused(data: DataStruct, why: str) -> None:
    with pytest.raises(ValueError, match=why):
        qz.check_input(data, EXPECTS)


def test_position_match_ignores_a_renamed_column() -> None:
    with pytest.warns(UserWarning, match="by position"):
        assert qz.check_input(_data("renamed"), EXPECTS, match="position").n_channels == 1


def test_an_older_recipes_width_is_checked_as_qz_run_checks_it() -> None:
    old = {"columns": EXPECTS["columns"], "metadata": [], "widthBounds": [2, 2, 2]}
    assert qz.check_input(_data("M", "T"), old).n_channels == 2
    with pytest.raises(ValueError, match="column the recipe adds"):
        qz.check_input(_data("M", "T", "V"), old)

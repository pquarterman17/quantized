"""XRD CSV export audit regressions."""

from __future__ import annotations

import pytest

from quantized.datastruct import DataStruct
from quantized.io.xrd_csv import format_xrd_csv


@pytest.mark.parametrize("unit", ["counts/s", "cts/s", "counts/sec", "CPS"])
def test_rate_units_are_not_read_as_counts(unit: str) -> None:
    ds = DataStruct.create([10.0], [[50.0]], labels=["Intensity"], units=[unit],
                           metadata={"counting_time": 2.0})
    lines = format_xrd_csv(ds, include_metadata=False).splitlines()
    assert lines == ["X Axis,Intensity (cps),Intensity (counts)", "10.000000,50,100"]


def test_map_is_refused_not_exported_as_a_scan() -> None:
    ds = DataStruct.create(
        [10.0, 10.1], [[10.0, 5.0, 111.0], [10.1, 5.0, 222.0]],
        labels=["2Theta", "Omega", "Intensity"], units=["deg", "deg", "counts"],
        metadata={"is2D": True},
    )
    with pytest.raises(ValueError, match="2-D map"):
        format_xrd_csv(ds)

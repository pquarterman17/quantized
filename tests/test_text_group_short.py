"""A text category column that stops before the sheet's last row (wave 32, F-180).

The app's rule (``lib/groupableColumns.textGroupColumns`` and ``textCellsLineUp``): the column's
missing cells, trailing or not, are a missing category, and such a row joins no group. The fixture
``tests/fixtures/wire/text_group_short.json`` is asserted here against pandas and in
``frontend/src/lib/textGroupShort.test.ts`` against the TypeScript rule.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from quantized.calc.encoding_text import append_text_factors
from quantized.datastruct import DataStruct

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "text_group_short.json").read_text("utf-8")
)


def _padded() -> pd.Series:
    cells = [*FIXTURE["cells"], *([None] * (FIXTURE["rows"] - len(FIXTURE["cells"])))]
    clean = [
        None if c is None or str(c).strip().lower() in ("", "nan") else str(c).strip()
        for c in cells
    ]
    return pd.Series(clean, dtype=object)


def test_fixture_counts_are_pandas_value_counts() -> None:
    s = _padded()
    assert s.value_counts(dropna=True).to_dict() == FIXTURE["counts"]
    assert int(s.isna().sum()) == FIXTURE["left_out"]
    assert list(s.dropna().unique()) == FIXTURE["levels"]  # first-appearance order
    codes = [None if c is None else FIXTURE["levels"].index(c) for c in s]
    assert codes == FIXTURE["codes"]


def test_the_server_codes_a_short_column_the_same_way() -> None:
    """The export side (``append_text_factors``) already pads a short column with blanks."""
    n = FIXTURE["rows"]
    ds = DataStruct.create(
        time=np.arange(1.0, n + 1),
        values=np.arange(float(n)).reshape(n, 1),
        labels=["val"],
        units=[""],
        metadata={"text_columns": {"cat": FIXTURE["cells"]}},
    )
    out = append_text_factors(ds, ["cat"])
    got = [None if np.isnan(v) else int(v) for v in out.values[:, 1]]
    assert got == FIXTURE["codes"]
    assert out.cat_levels is not None and list(out.cat_levels[1]) == FIXTURE["levels"]

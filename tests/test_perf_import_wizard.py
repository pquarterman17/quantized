"""The wizard parse's shortcuts give the plain per-cell result, and stay taken."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.io import _delimited_layout as layout
from quantized.io import _time_of_day as tod
from quantized.io import import_parse as ip
from quantized.io.import_preview import guess_settings, preview_import

ROWS = [
    ["1", "2.5", " 3 "],
    ["", "nan", "-inf"],
    ["1.5D+03", "1_000", "0x10"],
    ["abc", "1,5", "\u00a07\u00a0"],
    ["4"],
    [],
    ["5", "6", "7", "8", ""],
    ["12:30:00", "2024-01-02", "  "],
    ["", "", "", "", "", "9"],
    ["x", "y", "", ""],
]


def _plain_matrix(rows: list[list[str]], n_cols: int) -> np.ndarray:
    out = np.full((len(rows), n_cols), np.nan)
    for i, row in enumerate(rows):
        for k in range(min(len(row), n_cols)):
            out[i, k] = layout._to_float(row[k])
    return out


@pytest.mark.parametrize("n_cols", [0, 1, 3, 6])
def test_numeric_matrix_matches_per_cell(n_cols: int) -> None:
    assert ip._numeric_matrix(ROWS, n_cols).tobytes() == _plain_matrix(ROWS, n_cols).tobytes()


def test_effective_ncols_matches_full_scan() -> None:
    def plain(rows: list[list[str]]) -> int:
        return max((k + 1 for r in rows for k, c in enumerate(r) if c.strip()), default=0)

    for start in range(len(ROWS)):
        for end in range(start, len(ROWS) + 1):
            assert ip._effective_ncols(ROWS[start:end]) == plain(ROWS[start:end])


def _text(rows: int) -> str:
    body = "".join(f"{i},{i * 0.5},{i % 7}\n" for i in range(rows))
    return "a,b,c\n" + body


def test_numeric_file_skips_per_cell_work(monkeypatch: pytest.MonkeyPatch) -> None:
    """Call counts, not the clock: a clean file converts row by row, and the
    time-column check reads its sample, not every row."""
    calls = {"to_float": 0, "filled": 0}
    real_to_float, real_filled = layout._to_float, tod._filled

    def to_float(token: str) -> float:
        calls["to_float"] += 1
        return real_to_float(token)

    def filled(cell: str) -> Any:
        calls["filled"] += 1
        return real_filled(cell)

    text = _text(5000)
    settings = guess_settings(text)
    monkeypatch.setattr(layout, "_to_float", to_float)
    monkeypatch.setattr(tod, "_filled", filled)
    result = preview_import(text, settings)
    assert result["n_data_rows"] == 5000
    assert calls["to_float"] == 0
    assert calls["filled"] <= 3 * tod._SAMPLE

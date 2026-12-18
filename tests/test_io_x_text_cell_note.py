"""A text cell in the X column is named, as one in a Y column already was.

`import_csv` noted ``Column 'y' is numeric; 1 text cell ('red') was read as
missing`` but said nothing when the same cell sat in X, leaving a NaN in the
axis with no explanation.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from quantized.io.delimited import import_csv


def _read(tmp_path: Path, body: str):  # type: ignore[no-untyped-def]
    p = tmp_path / "t.csv"
    p.write_text(body, encoding="utf-8")
    return import_csv(p)


def test_a_text_cell_in_x_is_named(tmp_path: Path) -> None:
    d = _read(tmp_path, "x,y\n1,2\nred,3\n3,4\n4,5\n")
    assert np.isnan(d.time[1])
    assert any("Column 'x'" in n and "'red'" in n for n in d.metadata["notes"])


def test_clean_x_gets_no_note(tmp_path: Path) -> None:
    d = _read(tmp_path, "x,y\n1,2\n2,3\n3,4\n")
    assert "notes" not in d.metadata


def test_a_date_x_is_not_a_text_cell_note(tmp_path: Path) -> None:
    d = _read(tmp_path, "date,y\n2024-01-01,1\n2024-01-02,2\n")
    assert not any("read as missing" in n for n in d.metadata.get("notes", []))


def test_a_clock_x_is_not_a_text_cell_note(tmp_path: Path) -> None:
    d = _read(tmp_path, "t,y\n10:00:00,1\n10:05:00,2\n")
    assert not any("read as missing" in n for n in d.metadata.get("notes", []))

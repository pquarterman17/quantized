"""A delimiter that splits every line identically outranks whitespace.

Free-text cells carry spaces, so a whitespace-run count follows the wording
of the text ("Insufficient solder flux" has two spaces) and used to outvote
the real, perfectly uniform comma/tab/semicolon.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.io._delimited_layout import _detect_delimiter
from quantized.io._delimiter_vote import vote_lines
from quantized.io.delimited import import_csv

ROWS = [
    ("Component misaligned", "14.36"),
    ("Insufficient solder flux", "21.98"),
    ("Cold joint", "18.10"),
    ("Lifted pad / tombstone", "6.39"),
    ("Bridged pins on connector", "9.5"),
]


def _write(tmp_path: Path, sep: str, header: tuple[str, str]) -> Path:
    p = tmp_path / "t.csv"
    p.write_text("\n".join(sep.join(r) for r in [header, *ROWS]) + "\n", encoding="utf-8")
    return p


@pytest.mark.parametrize("sep", [",", "\t", ";"])
def test_spaced_text_keeps_real_delimiter(tmp_path: Path, sep: str) -> None:
    d = import_csv(_write(tmp_path, sep, ("Defect type", "Rework minutes")))
    assert d.metadata["delimiter"] == sep
    assert d.metadata["all_column_names"] == ["Defect type", "Rework minutes"]
    assert d.values.shape[0] == len(ROWS)
    cols = [d.time, *d.values.T]
    assert any(np.allclose(c, [14.36, 21.98, 18.10, 6.39, 9.5]) for c in cols)


def test_whitespace_aligned_file_still_whitespace() -> None:
    lines = ["1.0   2.0   3.0", "2.0   2.5   3.5", "3.0   2.7   3.9"]
    assert _detect_delimiter(lines) == " "


def test_decimal_comma_whitespace_file_not_comma() -> None:
    lines = ["1,5 2 3", "2,5 2 3", "3,5 2 3"]
    assert _detect_delimiter(lines) == " "


def test_semicolon_decimal_comma_unchanged() -> None:
    assert _detect_delimiter(["1,5;2,5", "2,5;3,5", "3,5;4,5"]) == ";"


def test_ragged_comma_does_not_beat_whitespace() -> None:
    # Commas vary line to line: no uniform delimiter, whitespace stays.
    lines = ["1.0 2.0 3.0, x", "2.0 2.5 3.5", "3.0 2.7 3.9"]
    assert _detect_delimiter(lines) == " "


def test_vote_lines_roundtrip() -> None:
    assert _detect_delimiter(vote_lines("a b,c\nd e f,g\n")) == ","


def test_missing_values_stay_nan_not_dropped(tmp_path: Path) -> None:
    p = tmp_path / "m.csv"
    p.write_text("x,y\n1,2\n2,\n3,n/a\n4,NaN\n5,9\n", encoding="utf-8")
    d = import_csv(p)
    assert len(d.time) == 5  # every row kept; blanks are NaN, nothing dropped
    assert np.isnan(d.values[1:4, 0]).all()

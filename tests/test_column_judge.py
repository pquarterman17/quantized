"""The pure parts of the column judge and oracle tools (tools/plot_corpus): synthetic input."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))

import column_judge  # noqa: E402
import column_oracle  # noqa: E402


def _sheet(rows: int, head: float | None, *names: str) -> dict[str, object]:
    return {"columns": [{"name": n, "rows": rows, "head": [head]} for n in names]}


def test_sheets_of_one_shape_pair_by_what_they_hold_then_by_position() -> None:
    sheets = [_sheet(5, 1.0, "A", "B"), _sheet(5, 2.0, "A", "B")]
    keys = {
        "Book": {"A": {"rows": 5, "head": [2.0]}, "B": {"rows": 5, "head": [2.0]}},
        "Book@2": {"A": {"rows": 5, "head": [1.0]}, "B": {"rows": 5, "head": [1.0]}},
    }
    assert column_judge.match_sheets(sheets, keys, "Book") == {0: "Book@2", 1: "Book"}  # type: ignore[arg-type]
    tied = {
        "Book": {"A": {"rows": 5, "head": [None]}, "B": {"rows": 5, "head": [None]}},
        "Book@2": {"A": {"rows": 5, "head": [None]}, "B": {"rows": 5, "head": [None]}},
    }
    flat = [_sheet(5, None, "A", "B"), _sheet(5, None, "A", "B")]
    assert column_judge.match_sheets(flat, tied, "Book") == {0: "Book", 1: "Book@2"}  # type: ignore[arg-type]


def test_a_sheet_with_no_column_in_common_is_unpaired() -> None:
    assert (
        column_judge.match_sheets([_sheet(3, 1.0, "Q")], {"Book": {"A": {"rows": 3}}}, "Book") == {}
    )  # type: ignore[arg-type]


def test_the_deadline_follows_the_file_size() -> None:
    mb = 1 << 20
    assert [column_oracle.deadline_for(n * mb) for n in (1, 5, 6, 15, 16)] == [
        60,
        60,
        120,
        120,
        300,
    ]


def test_fake_and_synthetic_fixtures_are_listed_not_loaded(tmp_path: Path) -> None:
    for rel in ("p/tests/fixtures/synthetic/a.opju", "p/mock_two.opju", "p/real/b.opju"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_bytes(b"x" * 200_000)
    real, fake = column_oracle.projects(tmp_path)
    assert [p.name for p in real] == ["b.opju"]
    assert sorted(p.name for p in fake) == ["a.opju", "mock_two.opju"]

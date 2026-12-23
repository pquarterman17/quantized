"""Which worksheet a saved ``.opju`` fit read (ledger F-1521, F-1522).

The text of a fit names its sheet as it was called at fit time, so these pin the rule that
the name never picks a sheet: Origin's link record does, else the fit's own statistics.
Real Origin 2026b files decided both (renamed, reordered, swapped names, two books with one
long name, row range, moved columns, deleted sheet).
"""

from __future__ import annotations

from types import SimpleNamespace

import numpy as np
import pytest

from quantized.datastruct import DataStruct
from quantized.io.origin_project import opju_fit_source
from quantized.io.origin_project.opju_data_ranges import DataRange, RangeRecord
from quantized.io.origin_project.opju_fit_sessions import FitSession
from quantized.io.origin_project.opju_fit_source import locate_fits

_X = np.arange(1.0, 11.0)
_NOISE = np.array([0.1, -0.2, 0.05, 0.0, 0.15, -0.1, -0.05, 0.2, -0.15, 0.0])


def _sheet(key: str, slope: float, icpt: float, **md: object) -> DataStruct:
    y = icpt + slope * _X + _NOISE
    return DataStruct(
        time=_X,
        values=np.column_stack([y, np.full(10, 0.5)]),
        labels=("B", "C"),
        units=("", ""),
        metadata={
            "origin_book": key,
            "x_column_name": "A",
            "origin_column_names": ["B", "C"],
            **md,
        },
    )


def _session(data: DataStruct, rows: slice = slice(None), **kw: object) -> FitSession:
    """The session Origin would save for a line fit of ``data``'s first column."""
    x, y = data.time[rows], data.values[rows, 0]
    b, a = np.polyfit(x, y, 1)
    fields: dict[str, object] = {
        "function": "Line",
        "params": (("A", float(a)), ("B", float(b))),
        "book": "Book",
        "sheet": "Old name",
        "x_col": "A",
        "y_col": "B",
        "offset": 0,
        "weighting": "No Weighting",
        "pts": len(x),
        "ssr": float(np.sum((y - a - b * x) ** 2)),
    }
    return FitSession(**{**fields, **kw})  # type: ignore[arg-type]


BOOKS = [_sheet("Book", 2.0, 1.0), _sheet("Book@2", -1.5, 9.5), _sheet("Book@3", 0.5, 3.0)]


def test_without_a_link_the_statistics_pick_the_one_matching_sheet_whatever_its_name() -> None:
    for i, data in enumerate(BOOKS):
        ((at,),) = locate_fits(BOOKS, b"", [_session(data, sheet="Sheet1")])
        assert (at.dataset, at.y_channel, at.x_channel, at.unresolved) == (i, 0, None, "")


def test_sheets_holding_the_same_data_stay_unresolved_and_are_all_offered() -> None:
    books = [BOOKS[1], _sheet("Book@2", -1.5, 9.5)]
    (found,) = locate_fits(books, b"", [_session(books[0])])
    assert [at.dataset for at in found] == [0, 1]
    assert all("more than one worksheet matches" in at.unresolved for at in found)


def test_a_fit_no_sheet_reproduces_stays_unresolved() -> None:
    gone = _session(_sheet("Book@9", 7.0, -2.0))
    (found,) = locate_fits(BOOKS, b"", [gone])
    assert all("none could be confirmed" in at.unresolved for at in found)


def test_masked_rows_and_a_weight_column_are_part_of_the_proof() -> None:
    data = _sheet("Book", 2.0, 1.0, origin_masked_rows={"B": [2, 3]})
    x, y = np.delete(_X, [2, 3]), np.delete(data.values[:, 0], [2, 3])
    b, a = np.polyfit(x, y, 1)
    s = _session(
        data,
        params=(("A", float(a)), ("B", float(b))),
        pts=8,
        ssr=float(np.sum((y - a - b * x) ** 2 / 0.25)),
        weighting="Instrumental (=1/ei^2)",
        w_col="C",
    )
    ((at,),) = locate_fits([data], b"", [s])
    assert (at.masked, at.w_channel, at.unresolved, at.blocked) == ((2, 3), 1, "", "")


def _link(monkeypatch: pytest.MonkeyPatch, sheet_id: int, *ranges: DataRange) -> None:
    """A link record ``77`` on the sheet with object id ``sheet_id`` (12 = ``Book@2``,
    whose columns are A, B, C in order)."""
    ids = (sheet_id,) * len(ranges) + (0,)
    record = RangeRecord(77, ids, "", tuple(ranges))
    monkeypatch.setattr(opju_fit_source, "read_range_records", lambda _raw: {77: record})
    link = SimpleNamespace(
        sheets={12: SimpleNamespace(book="Book", key="Book@2")},
        columns={"Book@2": ["A", "B", "C"]},
    )
    monkeypatch.setattr(opju_fit_source, "_Link", lambda _raw: link)


def test_the_link_record_gives_sheet_columns_and_rows(monkeypatch: pytest.MonkeyPatch) -> None:
    _link(monkeypatch, 12, DataRange("X", 2, 0, 7, 0), DataRange("Y", 2, 1, 7, 1))
    # the text still calls another sheet's name, and its statistics would match sheet 1
    ((at,),) = locate_fits(BOOKS, b"", [_session(BOOKS[0], uid=77, sheet="Sheet1")])
    assert (at.dataset, at.y_channel, at.x_channel, at.rows) == (1, 0, None, (2, 7))
    assert (at.x_name, at.y_name, at.unresolved) == ("A", "B", "")


def test_a_moved_column_is_followed_by_position(monkeypatch: pytest.MonkeyPatch) -> None:
    _link(monkeypatch, 12, DataRange("X", 0, 0, -1, 0), DataRange("Y", 0, 2, -1, 2))
    ((at,),) = locate_fits(BOOKS, b"", [_session(BOOKS[1], uid=77)])
    assert (at.y_name, at.y_channel, at.rows) == ("C", 1, None)


@pytest.mark.parametrize(
    ("sheet_id", "ranges", "reason"),
    [
        (12, (), "no longer in the project"),
        (99, (DataRange("X", 0, 0, -1, 0), DataRange("Y", 0, 1, -1, 1)), "could not be read"),
        (12, (DataRange("X", 0, 0, -1, 0), DataRange("Y", 0, 5, -1, 5)), "could not be read"),
        (12, (DataRange("X", 0, 0, 4, 0), DataRange("Y", 0, 1, -1, 1)), "could not be read"),
    ],
)
def test_a_link_that_cannot_be_followed_is_not_guessed(
    monkeypatch: pytest.MonkeyPatch, sheet_id: int, ranges: tuple[DataRange, ...], reason: str
) -> None:
    _link(monkeypatch, sheet_id, *ranges)
    ((at,),) = locate_fits(BOOKS, b"", [_session(BOOKS[1], uid=77)])
    assert at.y_channel is None and reason in at.unresolved


def test_a_linked_sheet_whose_data_changed_says_so(monkeypatch: pytest.MonkeyPatch) -> None:
    _link(monkeypatch, 12, DataRange("X", 0, 0, -1, 0), DataRange("Y", 0, 1, -1, 1))
    ((same,),) = locate_fits(BOOKS, b"", [_session(BOOKS[1], uid=77)])
    assert same.note == ""
    short = _session(BOOKS[1], slice(0, 9), uid=77)  # a row was added after the fit
    ((at,),) = locate_fits(BOOKS, b"", [short])
    assert at.y_channel == 0 and "new fit may differ" in at.note

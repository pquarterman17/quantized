"""The Import Wizard offers "date" per column, and reads it as direct import does.

A column that reads as dates is detected (``time_kind`` ``date``) and offered, never proposed (a
guess must not move a file's
default roles); chosen, it becomes UTC epoch seconds by direct import's own parser and rule,
with ``time_columns[name]`` ``datetime``
(or the sheet's ``time_is_datetime`` flag when it is the X column). A clock column is not a date
column and a date column is not a clock.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from quantized.io import _time_of_day as tod
from quantized.io.delimited import import_csv
from quantized.io.import_preview import ImportSettings, guess_settings, parse_import, preview_import

BODY = "Temp,Stamp,Reading\n1,2026-03-24,10\n2,2026-03-25,11\n3,2026-03-26,12\n"


def _settings(formats: list[str | None] | None, roles: list[str] | None = None) -> ImportSettings:
    base = guess_settings(BODY)
    return ImportSettings(
        **{**base.to_dict(), "time_formats": formats, **({"roles": roles} if roles else {})}
    )


def test_a_date_column_is_detected_and_offered_but_not_proposed() -> None:
    s = guess_settings(BODY)
    assert tod.time_column_kinds([r.split(",") for r in BODY.splitlines()[1:]], 3) == [
        None,
        "date",
        None,
    ]
    assert s.time_formats == [None, "text", None]  # offered as text: the default roles do not move
    assert list(s.roles) == [
        "x",
        "y",
        "y",
    ]  # unchanged: the date column is not read as numbers on a guess
    cols = preview_import(BODY, s)["columns"]
    assert cols[1]["time_kind"] == "date" and cols[1]["time_format"] == "text"


def test_choosing_date_reads_it_like_direct_import(tmp_path: Path) -> None:
    ds = parse_import(BODY, _settings([None, "date", None], ["x", "y", "y"]))
    assert list(ds.labels) == ["Stamp", "Reading"]
    assert ds.metadata["time_columns"] == {"Stamp": "datetime"}
    path = tmp_path / "d.csv"
    path.write_text(BODY)
    direct = import_csv(path, time_column="Stamp")
    np.testing.assert_allclose(ds.values[:, 0], direct.time)
    assert any("Stamp" in n and "read as dates" in n for n in ds.metadata.get("notes", []))


def test_a_date_column_as_x_sets_the_sheets_own_flag() -> None:
    ds = parse_import(BODY, _settings([None, "date", None], ["y", "x", "y"]))
    assert ds.metadata["time_is_datetime"] is True
    assert (
        "time_columns" not in ds.metadata
    )  # the X column is the sheet's own flag, not a channel entry
    assert ds.time[0] == 1774310400.0


def test_a_text_choice_and_a_wrong_kind_stay_text() -> None:
    assert tod.resolve_formats(["date", "date", "clock"], ["clock", None, "date"]) == [
        "text",
        "text",
        "text",
    ]
    assert tod.resolve_formats(["date"], ["date"]) == ["date"]
    assert tod.clean_time_formats(["date", "fortnight"]) == ["date", "text"]

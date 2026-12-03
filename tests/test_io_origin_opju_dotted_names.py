"""Columns whose short name ends in a dot (decode-ledger F-511).

Origin keeps the dots of the long name a short name is derived from ("Wavelength nm." is stored
``Wavelengthnm.``, "Abs." ``Abs.``): the dataset header ``Book_Wavelengthnm.`` was rejected by the
name grammar, so the column's data was not imported at all. A dot INSIDE the column part
(``Book3_E.Y2``) is a dataset attached to a column, which Origin lists as no column.
"""

from __future__ import annotations

import pytest

from opju_fixture import block, header
from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_unread_x import dotted_datasets


def _names(*names: str) -> list[str]:
    blob = b"".join(bytes(1) + block(header(n, kind=0x10, total=3, used=3, size=8)) for n in names)
    return [h.name for h in find_headers(blob)]


@pytest.mark.parametrize("name", ["B_Wavelengthnm.", "B_Abs.", "B_Abs.@2", "B_x."])
def test_a_trailing_dot_is_part_of_a_column_name(name: str) -> None:
    assert _names(name) == [name]


@pytest.mark.parametrize("name", ["B_E.Y2", "B_F@3.Y2", "B_.", "B_a.b", "B_a..", "B_.x"])
def test_any_other_dot_is_not_a_column(name: str) -> None:
    assert _names(name) == []


def test_the_dotted_columns_of_a_file_are_listed_for_the_x_guard() -> None:
    blob = b"".join(
        bytes(1) + block(header(n, kind=0x10, total=3, used=3, size=8))
        for n in ("W_A", "W_Wavelengthnm.", "W_Abs.@2")
    )
    assert dotted_datasets(blob) == ["W_Wavelengthnm.", "W_Abs.@2"]


@pytest.mark.realdata
def test_reaction_kinetics_imports_its_wavelength_column() -> None:
    """``reaction kinetics 500mM.opju`` book ``A10``: Origin lists ``Wavelengthnm.`` and ``Abs.``
    first, 601 rows each like every other column (COM, ``column_oracle``); the wavelengths run
    200 to 800 nm (the Graph2 read-back, F-485)."""
    from origin_corpus import origin_corpus_dir
    from quantized.io.origin_project.opju import parse_opju

    found = sorted(origin_corpus_dir().rglob("reaction kinetics 500mM.opju"))
    if not found:
        pytest.skip("reaction kinetics 500mM.opju not present")
    cols = dict(parse_opju(found[0]).books["A10"])
    assert list(cols)[:2] == ["Wavelengthnm.", "Abs."]
    assert len(cols["Wavelengthnm."]) == len(cols["Abs."]) == len(cols["A"]) == 601
    assert (min(cols["Wavelengthnm."]), max(cols["Wavelengthnm."])) == (200.0, 800.0)

"""A units row under a plain PPMS-style header is units, not swallowed (F8)."""

from __future__ import annotations

import pytest

from quantized.io.registry import import_auto

BODY = "-100\t-1.0\n0\t0.1\n100\t1.0\n200\t1.1\n"


@pytest.mark.parametrize("ext", [".dat", ".txt", ".tsv"])
def test_tab_units_row_lands_in_units(tmp_path, ext):
    p = tmp_path / f"loop{ext}"
    p.write_text("Field\tMoment\nOe\temu\n" + BODY, encoding="utf-8", newline="")
    ds = import_auto(p)
    assert ds.labels == ("Moment",)
    assert ds.units == ("emu",)
    assert ds.time.tolist() == [-100.0, 0.0, 100.0, 200.0]
    assert ds.values[:, 0].tolist() == [-1.0, 0.1, 1.0, 1.1]


def test_ppms_dat_units_row_also_feeds_the_x_unit(tmp_path):
    p = tmp_path / "loop.dat"
    p.write_text("Field\tMoment\n(Oe)\t(emu)\n" + BODY, encoding="utf-8", newline="")
    ds = import_auto(p)
    assert ds.metadata["x_column_unit"] == "Oe"
    assert ds.units == ("emu",)


def test_numeric_second_row_is_still_data(tmp_path):
    p = tmp_path / "loop.dat"
    p.write_text("Field\tMoment\n" + BODY, encoding="utf-8", newline="")
    ds = import_auto(p)
    assert len(ds.time) == 4

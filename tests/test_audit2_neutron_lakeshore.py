"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

from quantized.io.registry import import_auto


def _write(tmp_path: Path, name: str, text: str) -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def test_lakeshore_preamble_with_commas(tmp_path: Path) -> None:
    text = "Lake Shore 7400, VSM, run two\nTemperature (K),Moment (emu)\n100,1\n200,2\n"
    ds = import_auto(_write(tmp_path, "l.csv", text))
    assert ds.labels == ("Moment",)
    assert ds.time.tolist() == [100.0, 200.0]


def test_lakeshore_units_row_under_the_names(tmp_path: Path) -> None:
    text = "Lake Shore 8600 VSM\nTemperature,Field,Moment\nK,Oe,emu\n100,1,5\n200,2,6\n300,3,7\n"
    ds = import_auto(_write(tmp_path, "l.csv", text))
    assert ds.time.tolist() == [100.0, 200.0, 300.0]
    assert (ds.metadata["x_column_name"], ds.metadata["x_column_unit"]) == ("Temperature", "K")
    assert (ds.labels, ds.units) == (("Moment",), ("emu",))


def test_lakeshore_two_column_preamble_is_not_the_names_row(tmp_path: Path) -> None:
    text = "Lake Shore 7400, VSM\nTemperature (K),Moment (emu)\n100,1\n"
    assert import_auto(_write(tmp_path, "l.csv", text)).labels == ("Moment",)

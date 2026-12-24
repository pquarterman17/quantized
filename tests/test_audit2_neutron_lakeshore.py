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

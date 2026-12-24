"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

from quantized.io.registry import import_auto


def _write(tmp_path: Path, name: str, text: str) -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def test_datA_without_measurement_does_not_call_theory_R(tmp_path: Path) -> None:
    ds = import_auto(
        _write(tmp_path, "a.datA", "# Q (1/A) dQ (1/A) theory fresnel\n0.01 0.001 0.9 1\n")
    )
    assert ds.labels == ("dQ", "theory", "fresnel")
    assert ds.units == ("Å⁻¹", "", "")
    assert "error_channels" not in ds.metadata


def test_pnr_reports_dropped_rows(tmp_path: Path) -> None:
    text = "Q\tR++\tdR++\n1/A\t\t\n0.1\t1\t0.1\n0.2\t\t0.1\n0.3\t1\t0.1\n"
    ds = import_auto(_write(tmp_path, "p.pnr", text))
    assert ds.n_points == 2
    assert ds.metadata["dropped_rows"] == 1

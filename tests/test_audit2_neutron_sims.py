"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto


def _write(tmp_path: Path, name: str, text: str) -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


@pytest.mark.parametrize("header", ["Depth (A)", "Depth [Ang]", "Depth (\u212b)"])
def test_sims_angstrom_depth_is_not_labelled_nm(tmp_path: Path, header: str) -> None:
    ds = import_auto(_write(tmp_path, "s.csv", f"SIMS\n{header},B\n10,1e18\n20,1e18\n"))
    assert ds.metadata["x_column_unit"] == "A"

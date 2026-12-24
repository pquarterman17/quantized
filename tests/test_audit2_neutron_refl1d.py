"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

from quantized.io.registry import import_auto


def _write(tmp_path: Path, name: str, text: str) -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def test_refl1d_trailing_comment_does_not_replace_column_line(tmp_path: Path) -> None:
    text = "# z (A) rho (1e-6/A2)\n# rho of sample\n0 1\n1 2\n"
    ds = import_auto(_write(tmp_path, "r.dat", text))
    assert ds.metadata["x_column_name"] == "z"
    assert ds.labels == ("rho",)


def test_refl1d_never_drops_unnamed_columns(tmp_path: Path) -> None:
    ds = import_auto(_write(tmp_path, "r.dat", "# q and r data\n1 2 3 4 5 6\n2 3 4 5 6 7\n"))
    assert ds.n_channels == 5

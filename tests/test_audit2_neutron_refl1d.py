"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.refl1d import import_refl1d_dat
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


@pytest.mark.parametrize(
    "text",
    [
        "# fit of sample A\n# Q (1/A) dQ (1/A) R dR theory fresnel\n1 .1 1 .1\n",
        "# Q (1/A) dQ (1/A) R dR\n# refit of run four here\n1 .1 1 .1 7 8\n",
    ],
)
def test_refl1d_prose_comment_is_never_the_column_line(tmp_path: Path, text: str) -> None:
    path = tmp_path / "a-refl.dat"
    path.write_text(text)
    ds = import_refl1d_dat(path)
    assert ds.metadata["x_column_name"] == "Q"
    assert ds.labels[:3] == ("dQ", "R", "dR")

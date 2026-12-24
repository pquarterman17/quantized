"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto

_ORT = (
    "# # ORSO reflectivity data file | 1.0 standard | YAML encoding | "
    "https://www.reflectometry.org/\n"
)


def _write(tmp_path: Path, name: str, text: str) -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def test_orso_mixed_q_units_are_converted(tmp_path: Path) -> None:
    blocks = "".join(
        f"# data_set: {i}\n# columns:\n# - {{name: Qz, unit: 1/{u}}}\n# - {{name: R}}\n"
        f"# - {{error_of: Qz}}\n{q} 1 {q}\n"
        for i, u, q in (("a", "angstrom", 0.01), ("b", "nm", 0.2))
    )
    ds = import_auto(_write(tmp_path, "o.ort", _ORT + blocks))
    assert ds.time.tolist() == pytest.approx([0.01, 0.02])
    assert ds.values[1, -1] == pytest.approx(0.02)


def test_orso_deeply_nested_header_is_a_value_error(tmp_path: Path) -> None:
    text = _ORT + "# columns: " + "[" * 5000 + "]" * 5000 + "\n0.01 1\n"
    with pytest.raises(ValueError, match="nested too deeply"):
        import_auto(_write(tmp_path, "o.ort", text))


@pytest.mark.parametrize("unit", ["A^-1", "angstrom^-1", "Å^-1", "1/Å", "1/A"])
def test_orso_spellings_of_one_q_unit_are_one_unit(tmp_path: Path, unit: str) -> None:
    def block(u: str, name: str) -> str:
        return (f"# data_set: {name}\n# columns:\n# - {{name: Qz, unit: {u}}}\n"
                "# - {name: R}\n0.1 1\n0.2 0.5\n")

    text = _ORT + block("1/angstrom", "up") + block(unit, "down")
    ds = import_auto(_write(tmp_path, "a.ort", text))
    assert ds.time.tolist() == [0.1, 0.2, 0.1, 0.2]
    assert "notes" not in ds.metadata

"""A tag after the unit (``Current (A) [filt]``) is part of the name, not the unit."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io._header_units import _extract_units
from quantized.io.registry import import_auto


@pytest.mark.parametrize(
    ("header", "unit", "label"),
    [
        ("Current (A) [filt]", "A", "Current [filt]"),
        ("Current (A) [bwd] [filt]", "A", "Current [bwd] [filt]"),
        ("LI Demod 1 X (A) [00001]", "A", "LI Demod 1 X [00001]"),
        ("Current [bwd] (A)", "A", "Current [bwd]"),
        ("Long Moment [w/o ABS] (emu)", "emu", "Long Moment [w/o ABS]"),
        # The bracket may be the unit: only known tags are peeled off.
        ("Moment (filtered) [emu]", "emu", "Moment (filtered)"),
        ("Moment [emu]", "emu", "Moment"),
        ("Signal [filt]", "filt", "Signal"),
        ("[filt]", "", "[filt]"),
        ("() [filt]", "filt", "()"),
    ],
)
def test_unit_and_label(header: str, unit: str, label: str) -> None:
    assert _extract_units(header) == (unit, label)


def test_blank_padded_tags_stay_linear() -> None:
    header = "a" + " [1]" * 20_000 + " " * 20_000 + "x"
    assert _extract_units(header) == ("", header)


def test_nanonis_spectroscopy_columns_keep_their_units(tmp_path: Path) -> None:
    scales = (1.0, 1e-9, 2e-9, 3e-9)
    rows = "\n".join("\t".join(f"{v * k:.5E}" for k in scales) for v in (-2.0, -1.0, 0.0, 1.0, 2.0))
    path = tmp_path / "sts.dat"
    path.write_text(
        "Experiment\tbias spectroscopy\t\nX (m)\t1.1E-6\t\n\n[DATA]\n"
        "Bias calc (V)\tCurrent (A)\tCurrent [bwd] (A)\tCurrent (A) [bwd] [filt]\n" + rows + "\n",
        encoding="utf-8",
    )
    data = import_auto(str(path))
    assert list(data.labels) == ["Current", "Current [bwd]", "Current [bwd] [filt]"]
    assert list(data.units) == ["A", "A", "A"]

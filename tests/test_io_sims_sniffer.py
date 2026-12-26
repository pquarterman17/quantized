"""The SIMS sniffer needs the structure of a SIMS export (audit 2026-12-26, B2).

The bare word "SIMS" in a comment used to send a generic CSV to the SIMS parser.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.registry import import_auto
from quantized.io.sims import is_sims_file


def _write(tmp_path: Path, text: str, name: str = "f.csv") -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


GENERIC = [
    "# Film B (SIMS pending)\nTemperature (K),Resistance (Ohm),Phase\n300,1,2\n290,3,4\n",
    "Temperature (K),Resistance (Ohm),Sample\n300,1,SIMS-12\n290,3,SIMS-12\n",
    "# SIMS next week\nT1,R1,T2,R2\n300,1,300,2\n290,3,290,4\n",
    "# secondary ion gauge off\nTime (s),Pressure (mbar)\n0,1e-9\n1,2e-9\n",
    "# trench depth 2 um; doped to 1e18 atoms/cc\nField (Oe),Moment (emu)\n1,2\n3,4\n",
    "# SIMS to follow\nDepth (nm),Temperature (K)\n0,300\n1,290\n",
]


@pytest.mark.parametrize("text", GENERIC)
def test_a_word_alone_does_not_make_a_sims_file(tmp_path: Path, text: str) -> None:
    path = _write(tmp_path, text)
    assert is_sims_file(path) is False
    ds = import_auto(path)
    assert ds.metadata["parser_name"] == "import_csv"
    assert ds.metadata["technique"] != "sims"


@pytest.mark.parametrize(
    "text",
    [
        "Depth (nm),B (atoms/cc),Si (atoms/cc)\n0,1e18,5e22\n1,2e18,5e22\n",
        "Depth (nm);H (atoms/cm3)\n0,5;1,2E+21\n1,0;1,3E+21\n",
        "SIMS\nDepth (A),B\n10,1e18\n20,1e18\n",
        "SIMS Lab\nCycle,30Si,27Al\n,counts/sec,counts/sec\n1,10,20\n2,11,21\n",
        "Drawn Curves,2\nSputter time (s),O,Cs2\n0,10,20\n1,11,21\n",
    ],
)
def test_sims_structure_is_recognised(tmp_path: Path, text: str) -> None:
    path = _write(tmp_path, text)
    assert is_sims_file(path) is True
    assert import_auto(path).metadata["parser_name"] == "import_sims"

"""``INFO`` lines of a QD .dat: both layouts, commas inside values, no change for MPMS3/VSM.

Regression: MPMS classic ``INFO, WEIGHT, 48.400`` was stored as {"48.400": "WEIGHT"}
because only ``INFO,<value>,<KEY>`` was understood, so the sample mass was never
offered in Magnetometry.
"""

from __future__ import annotations

import pytest

from quantized.io.qd import _parse_header
from quantized.io.qd_info import parse_info_lines


def _instrument(*info: str) -> dict[str, str]:
    lines = ["[Header]", *info, "[Data]"]
    header, start = _parse_header(lines)
    assert start == len(lines)
    return header["instrument"]


def test_classic_mpms_key_first() -> None:
    got = _instrument(
        "INFO, WEIGHT, 48.400",
        "INFO, NAME, pb6051",
        "INFO, APPNAME, MPMS MultiVu Application, Revision 1.60,  Build 081",
        "INFO, SEQUENCE FILE: pb6051.seq",
        "INFO, BACKGROUND DATA FILE:, None",
    )
    assert got["WEIGHT"] == "48.400"
    assert got["NAME"] == "pb6051"
    assert got["APPNAME"] == "MPMS MultiVu Application, Revision 1.60,  Build 081"
    assert got["SEQUENCE FILE"] == "pb6051.seq"
    assert got["BACKGROUND DATA FILE"] == "None"
    assert "48.400" not in got


def test_mpms3_value_first_unchanged_and_commas_in_value() -> None:
    got = _instrument(
        "INFO,7.2,SAMPLE_MASS",
        "INFO,,SAMPLE_SIZE",
        "INFO,0,MOMENT_UNITS",
        "INFO,MPMS3 Measurement Release 1.1.16 Build 399, MultiVu Release 2.3.4.15,APPNAME",
    )
    assert got["SAMPLE_MASS"] == "7.2"
    assert got["SAMPLE_SIZE"] == ""
    assert got["MOMENT_UNITS"] == "0"
    assert got["APPNAME"] == "MPMS3 Measurement Release 1.1.16 Build 399, MultiVu Release 2.3.4.15"


def test_ambiguous_line_follows_the_files_own_layout() -> None:
    # "NAME, ABC" is key-first AND key-last: the surrounding lines decide.
    classic = ["INFO, WEIGHT, 5.0", "INFO, COMMENT, hello", "INFO, NAME, ABC"]
    assert parse_info_lines(classic)["NAME"] == "ABC"
    modern = ["INFO,7.2,SAMPLE_MASS", "INFO,x,SAMPLE_COMMENT", "INFO,NAME,ABC"]
    assert parse_info_lines(modern)["ABC"] == "NAME"


def test_unknown_layout_keeps_the_original_reading() -> None:
    assert parse_info_lines(["INFO,some value,odd key"]) == {"odd key": "some value"}
    assert parse_info_lines(["INFO,only"]) == {}


@pytest.mark.parametrize(
    "path",
    ["magnetometry/vsm_mh_ip_b.dat", "magnetometry/mpms_mvsh.dat"],
)
def test_corpus_files_read_correctly_when_present(path: str) -> None:
    from pathlib import Path

    root = Path(__file__).resolve().parents[2] / "test-data" / "quantum-design"
    f = root / path
    if not f.exists():
        pytest.skip("test-data corpus not checked out")
    lines = f.read_text(encoding="utf-8", errors="replace").splitlines()
    header, _ = _parse_header(lines)
    ins = header["instrument"]
    assert all(k and k == k.strip() for k in ins)
    assert "APPNAME" in ins

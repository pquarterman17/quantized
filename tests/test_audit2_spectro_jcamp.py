"""Audit regressions for the JCAMP-DX parser."""

from __future__ import annotations

from pathlib import Path

import pytest
from numpy.testing import assert_allclose

from quantized.io._jcamp_asdf import decode_xydata
from quantized.io.jcamp import import_jcamp, import_jcamp_spectra


def _jdx(tmp_path: Path, body: str) -> Path:
    path = tmp_path / "a.jdx"
    path.write_text(f"##TITLE=t\n##JCAMP-DX=4.24\n##XUNITS=1/CM\n{body}\n##END=\n")
    return path


_XY = "##FIRSTX=1\n##LASTX=3\n##NPOINTS=3\n##XYDATA=(X++(Y..Y))\n1 10 20 30"


@pytest.mark.parametrize("label", ["XFACTOR", "YFACTOR"])
def test_jcamp_unreadable_factor_raises(tmp_path: Path, label: str) -> None:
    with pytest.raises(ValueError, match=label):
        import_jcamp(_jdx(tmp_path, f"##{label}=1,0E-4\n{_XY}"))


@pytest.mark.parametrize("label", ["FIRSTX", "LASTX"])
def test_jcamp_xydata_without_x_range_raises(tmp_path: Path, label: str) -> None:
    body = "\n".join(s for s in _XY.split("\n") if not s.startswith(f"##{label}"))
    with pytest.raises(ValueError, match="FIRSTX"):
        import_jcamp(_jdx(tmp_path, body))


def test_jcamp_xydata_declared_as_pairs_keeps_its_x(tmp_path: Path) -> None:
    body = "##FIRSTX=1\n##LASTX=9\n##NPOINTS=3\n##XYDATA=(XY..XY)\n1, 10\n2, 20\n9, 30"
    ds = import_jcamp(_jdx(tmp_path, body))
    assert_allclose(ds.time, [1, 2, 9])
    assert_allclose(ds.values[:, 0], [10, 20, 30])


def test_jcamp_peak_table_with_widths(tmp_path: Path) -> None:
    body = "##NPOINTS=2\n##PEAK TABLE=(XYW..XYW)\n100,5,1; 200,8,2"
    ds = import_jcamp(_jdx(tmp_path, body))
    assert_allclose(ds.time, [100, 200])
    assert_allclose(ds.values[:, 0], [5, 8])


@pytest.mark.parametrize(
    "body",
    [
        "##XYPOINTS=(XY..XY)\n1 10; 2 20; 3",
        "##NPOINTS=3\n##XYPOINTS=(XY..XY)\n1 10; 2 20",
    ],
)
def test_jcamp_cut_off_pairs_raise(tmp_path: Path, body: str) -> None:
    with pytest.raises(ValueError, match="truncated"):
        import_jcamp(_jdx(tmp_path, body))


def test_jcamp_affn_exponent_is_not_a_squeezed_digit() -> None:
    assert decode_xydata(["1.0E+3 1.5E+2 2.5e-1"]) == [150.0, 0.25]


def test_jcamp_assignment_text_may_hold_parentheses(tmp_path: Path) -> None:
    body = "##PEAK ASSIGNMENTS=(XYA)\n(100, 5, <C-H (stretch)>)"
    ds = import_jcamp(_jdx(tmp_path, body))
    assert ds.metadata["peak_assignments"] == ["C-H (stretch)"]


@pytest.mark.parametrize(
    ("form", "entry", "text"),
    [
        ("(XYA)", "<n -> pi*>", "n -> pi*"),
        ("(XYA)", "C(sp3)-H", "C(sp3)-H"),
        ("(XYMA)", "D, <CH2 (2, 4)>", "CH2 (2, 4)"),
    ],
)
def test_jcamp_assignment_with_brackets_or_arrows(
    tmp_path: Path, form: str, entry: str, text: str
) -> None:
    body = f"##PEAK ASSIGNMENTS={form}\n(100, 5, {entry})\n(200, 6, <CH2>)"
    ds = import_jcamp(_jdx(tmp_path, body))
    assert_allclose(ds.time, [100, 200])
    assert ds.metadata["peak_assignments"] == [text, "CH2"]
    assert "notes" not in ds.metadata


def test_jcamp_unreadable_assignment_is_noted(tmp_path: Path) -> None:
    body = "##PEAK ASSIGNMENTS=(XYA)\n(100, 5, <a>)\n(x, y, <b>)\n(200, 6, <c>)\n(300, 7"
    ds = import_jcamp(_jdx(tmp_path, body))
    assert_allclose(ds.time, [100, 200])
    assert ds.metadata["notes"][0].startswith("2 peak assignment")


def test_jcamp_peak_table_beside_xydata(tmp_path: Path) -> None:
    body = f"{_XY}\n##PEAK TABLE=(XY..XY)\n2, 20"
    sheets = import_jcamp_spectra(_jdx(tmp_path, body))
    assert [s.time.size for s in sheets] == [3, 1]
    assert "notes" not in sheets[0].metadata


@pytest.mark.parametrize("label", ["##FIRSTY=N/A", "##NPOINTS=3 points"])
def test_jcamp_sloppy_optional_labels_import(tmp_path: Path, label: str) -> None:
    body = _XY.replace("##NPOINTS=3\n", "" if "NPOINTS" in label else "##NPOINTS=3\n")
    assert import_jcamp(_jdx(tmp_path, f"{label}\n{body}")).time.size == 3

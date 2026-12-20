"""Bruker Nanoscope force-curve reader: a synthetic file with known numbers, the
refusals, and the real Dimension Icon sample from the corpus."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.io.bruker_force import import_bruker_force, is_bruker_force
from quantized.io.registry import import_auto

HARD = 0.000375  # V per LSB


def _file(
    tmp_path: Path, defl: np.ndarray, zs: np.ndarray, *, name: str = "f.001", spring: float = 0.5
) -> Path:
    """One extend and one retract block of 8 points per channel, as Nanoscope stores them."""
    n = len(defl) // 2

    def chan(ident: str, label: str, off: int, sens: str, k: float | None) -> str:
        lines = ["\\*Ciao force image list", f"\\Data offset: {off}", f"\\Data length: {4 * n}"]
        lines += ["\\Bytes/pixel: 2", f"\\Samps/line: {n} {n}"]
        if k is not None:
            lines.append(f"\\Spring Constant: {k}")
        lines.append(f'\\@4:Image Data: S [{ident}] "{label}"')
        lines.append(f"\\@4:Z scale: V [Sens. {sens}] ({HARD:.10f} V/LSB) 2.500000 V")
        return "\n".join(lines)

    head = "\n".join(
        [
            "\\*Force file list",
            "\\Date: 03:04:58 PM Thu May 17 2018",
            "\\*Ciao scan list",
            "\\@Sens. DeflSens: V 50.00000 nm/V",
            "\\@Sens. ZsensSens: V 1000.000 nm/V",
            chan("DeflectionError", "Deflection Error", 4096, "DeflSens", spring),
            chan("ZSensor", "Height Sensor", 4096 + 4 * n, "ZsensSens", 0.07),
            "\\*File list end",
            "",
        ]
    )
    raw = head.encode("latin-1").ljust(4096, b"\0")
    raw += defl.astype("<i2").tobytes() + zs.astype("<i2").tobytes()
    path = tmp_path / name
    path.write_bytes(raw)
    return path


def _blocks() -> tuple[np.ndarray, np.ndarray]:
    # both blocks stored from the surface outward: Z falls from 2000 to 1300 LSB
    z_ext = np.linspace(2000, 1300, 8)
    z_ret = np.linspace(2000, 1300, 8)
    d_ext = np.array([500, 300, 100, 10, 0, 0, 0, 0])
    d_ret = np.array([480, 200, -60, -80, -20, 0, 0, 0])
    return np.r_[d_ext, d_ret].astype(int), np.r_[z_ext, z_ret].astype(int)


def test_reads_time_ordered_columns_with_header_calibration(tmp_path: Path) -> None:
    d, z = _blocks()
    ds = import_bruker_force(_file(tmp_path, d, z))
    assert ds.labels == ("Deflection Error", "Z sensor")
    assert ds.units == ("V", "nm")
    v = np.asarray(ds.values)
    assert len(ds.time) == 16
    # the extend is reversed (far -> surface), the retract is as stored (surface -> far)
    assert v[0, 0] == pytest.approx(0.0) and v[7, 0] == pytest.approx(500 * HARD)
    assert v[8, 0] == pytest.approx(480 * HARD) and v[15, 0] == pytest.approx(0.0)
    assert v[7, 1] == pytest.approx(2000 * HARD * 1000.0)  # LSB -> V -> nm
    assert ds.metadata["bruker_spring_constant"] == 0.5
    assert ds.metadata["bruker_deflection_sensitivity"] == pytest.approx(50.0)


def test_dispatch_by_header_not_by_extension_alone(tmp_path: Path) -> None:
    d, z = _blocks()
    for name in ("curve.001", "curve.017", "curve.spm"):
        p = _file(tmp_path, d, z, name=name)
        assert is_bruker_force(p)
        assert import_auto(p).metadata["parser_name"] == "import_bruker_force"
    junk = tmp_path / "x.001"
    junk.write_bytes(b"not a nanoscope file")
    assert not is_bruker_force(junk)
    with pytest.raises(ValueError, match="no parser"):
        import_auto(junk)


def test_blocks_that_do_not_meet_at_the_turn_are_refused(tmp_path: Path) -> None:
    d, z = _blocks()
    z = z.copy()
    z[8:] = np.linspace(1200, 500, 8).astype(
        int
    )  # the retract starts nowhere near where the extend ended
    with pytest.raises(ValueError, match="do not meet at the turn"):
        import_bruker_force(_file(tmp_path, d, z))


def test_a_block_outside_the_file_is_refused(tmp_path: Path) -> None:
    d, z = _blocks()
    p = _file(tmp_path, d, z)
    p.write_bytes(p.read_bytes()[:-20])
    with pytest.raises(ValueError, match="outside the file"):
        import_bruker_force(p)


@pytest.mark.realdata
def test_real_dimension_icon_force_curve(corpus_dir: Path) -> None:
    path = corpus_dir / "bruker" / "afm" / "pycroscopy_BrukerReader_ForceCurve_Sapphire_TAP525.001"
    ds = import_auto(path)
    v = np.asarray(ds.values)
    assert len(ds.time) == 1024 and ds.units == ("V", "nm")
    assert ds.metadata["bruker_spring_constant"] == 90.0
    assert ds.metadata["bruker_deflection_sensitivity"] == pytest.approx(72.76923)
    # raw int16 read again by hand, no reader code: deflection LSB * 0.000375 V
    raw = path.read_bytes()
    ext = np.frombuffer(raw, "<i2", 512, 40960).astype(float) * HARD
    assert v[:512, 0] == pytest.approx(ext[::-1])
    # Z sensor in nm: LSB * 0.000375 V * 960.1708 nm/V
    zr = np.frombuffer(raw, "<i2", 512, 43008 + 1024).astype(float) * HARD * 960.1708
    assert v[512:, 1] == pytest.approx(zr)

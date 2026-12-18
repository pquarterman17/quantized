"""An XRDML scan the file marks as reflectivity is typed ``reflectometry`` (F9)."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io import import_auto
from quantized.io.technique import REFLECTOMETRY, XRD_POWDER

_XML = """<?xml version="1.0"?>
<xrdMeasurements xmlns="http://www.xrdml.com/XRDMeasurement/1.3">
 {comment}
 <xrdMeasurement measurementType="Scan" status="Completed">
  <usedWavelength intended="K-Alpha 1"><kAlpha1 unit="Angstrom">1.54</kAlpha1></usedWavelength>
  <scan appendNumber="0" status="Completed" scanAxis="{axis}">
   <dataPoints>
    <positions axis="2Theta" unit="deg"><startPosition>{a}</startPosition>
     <endPosition>{b}</endPosition></positions>
    <commonCountingTime unit="seconds">1.0</commonCountingTime>
    <intensities unit="counts">100000 50000 20000 9000 4000</intensities>
   </dataPoints>
  </scan>
 </xrdMeasurement>
</xrdMeasurements>"""


def _tech(tmp_path: Path, *, axis="2Theta-Omega", a=0.3, b=4.0, comment="") -> str:
    p = tmp_path / "s.xrdml"
    p.write_text(_XML.format(axis=axis, a=a, b=b, comment=comment))
    return str(import_auto(p).metadata["technique"])


def test_low_angle_coupled_scan_is_reflectometry(tmp_path):
    assert _tech(tmp_path) == REFLECTOMETRY


def test_low_angle_scan_with_xrr_keyword_is_reflectometry(tmp_path):
    comment = "<comment><entry>Measurement program=Film XRR new</entry></comment>"
    assert _tech(tmp_path, axis="Gonio", comment=comment) == REFLECTOMETRY


def test_wide_angle_coupled_scan_stays_powder(tmp_path):
    assert _tech(tmp_path, a=20.0, b=80.0) == XRD_POWDER


def test_wide_angle_scan_with_xrr_keyword_stays_powder(tmp_path):
    comment = "<comment><entry>XRR alignment then wide scan</entry></comment>"
    assert _tech(tmp_path, a=10.0, b=90.0, comment=comment) == XRD_POWDER


def test_low_angle_gonio_scan_without_hint_stays_powder(tmp_path):
    assert _tech(tmp_path, axis="Gonio") == XRD_POWDER


@pytest.mark.realdata
def test_epytaxy_xrr_corpus_anchor(corpus_dir: Path):
    path = corpus_dir / "panalytical" / "xrd" / "epytaxy_xrr.xrdml"
    if not path.exists():
        pytest.skip("epytaxy_xrr.xrdml missing")
    assert import_auto(path).metadata["technique"] == REFLECTOMETRY

"""XRDML carries the K-alpha2 line and its intensity ratio into metadata
(``alpha2``, ``ka2_ratio``) so the peak tools can fit tied doublets."""

from __future__ import annotations

from pathlib import Path

from quantized.io.xrdml import import_xrdml

_HEAD = """<?xml version="1.0"?>
<xrdMeasurements xmlns="http://www.xrdml.com/XRDMeasurement/2.1" status="Completed">
 <xrdMeasurement measurementType="Scan" status="Completed">
  <usedWavelength intended="K-Alpha 1">{lines}</usedWavelength>
  <scan appendNumber="0" status="Completed" scanAxis="2Theta">
   <dataPoints>
    <positions axis="2Theta" unit="deg"><startPosition>40</startPosition>
    <endPosition>42</endPosition></positions>
    <commonCountingTime unit="seconds">1.0</commonCountingTime>
    <counts unit="counts">1 2 3</counts>
   </dataPoints>
  </scan>
 </xrdMeasurement>
</xrdMeasurements>"""


def _meta(tmp_path: Path, lines: str) -> dict:
    p = tmp_path / "a.xrdml"
    p.write_text(_HEAD.format(lines=lines), encoding="utf-8")
    return import_xrdml(p).metadata


def test_both_lines_and_the_ratio_are_read(tmp_path):
    m = _meta(tmp_path, '<kAlpha1 unit="Angstrom">1.5405980</kAlpha1>'
                        '<kAlpha2 unit="Angstrom">1.5444260</kAlpha2>'
                        '<ratioKAlpha2KAlpha1>0.4800</ratioKAlpha2KAlpha1>')
    assert (m["wavelength_a"], m["alpha2"], m["ka2_ratio"]) == (1.540598, 1.544426, 0.48)


def test_a_file_without_the_second_line_omits_the_keys(tmp_path):
    m = _meta(tmp_path, '<kAlpha1 unit="Angstrom">1.5405980</kAlpha1>')
    assert m["wavelength_a"] == 1.540598 and "alpha2" not in m and "ka2_ratio" not in m

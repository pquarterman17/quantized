"""Bruker .brml (ZIP-of-XML) parser: synthetic guard-rail tests (CI) + a real
FAIRmat 1-D line scan decode (realdata).

The synthetic builder writes a minimal but structurally faithful RawData XML
(ScanInformation / ScanAxisInfo / Datum rows) into a ZIP, so CI exercises the
abscissa-column matching, last-column-is-intensity rule, and the refusal of
repeated line scans without shipping a binary. Multi-scan RSM maps are covered
by ``test_io_bruker_brml_rsm.py``.
"""

from __future__ import annotations

import zipfile
from pathlib import Path

import numpy as np
import pytest
from numpy.testing import assert_allclose

from quantized.io import import_auto
from quantized.io.bruker_brml import import_bruker_brml, is_bruker_brml


def _rawdata_xml(two_theta: list[float], counts: list[float]) -> str:
    start, stop = two_theta[0], two_theta[-1]
    inc = (stop - start) / (len(two_theta) - 1) if len(two_theta) > 1 else 1.0
    # Datum columns: plannedTime, measuredTime, TwoTheta, Theta, RecSpace, Counts
    data = "\n".join(
        f"<Datum>1,1,{tt},{tt / 2},{-0.1},{c}</Datum>"
        for tt, c in zip(two_theta, counts, strict=True)
    )
    return f"""<?xml version="1.0"?>
<RawData>
  <DataRoutes><DataRoute RouteFlag="Measured">
    <ScanInformation>
      <MeasurementPoints>{len(two_theta)}</MeasurementPoints>
      <ScanAxes>
        <ScanAxisInfo AxisId="TwoTheta" VisibleName="2Theta" Unit="°">
          <Start>{start}</Start><Stop>{stop}</Stop><Increment>{inc}</Increment>
        </ScanAxisInfo>
        <ScanAxisInfo AxisId="Theta" VisibleName="Omega" Unit="°">
          <Start>{start / 2}</Start><Stop>{stop / 2}</Stop><Increment>{inc / 2}</Increment>
        </ScanAxisInfo>
      </ScanAxes>
    </ScanInformation>
    {data}
  </DataRoute></DataRoutes>
</RawData>"""


def _make_brml(tmp_path: Path, scans: int = 1, name: str = "s.brml") -> Path:
    p = tmp_path / name
    tt = [10.0, 10.5, 11.0, 11.5, 12.0]
    counts = [100.0, 250.0, 900.0, 240.0, 110.0]
    with zipfile.ZipFile(p, "w") as zf:
        zf.writestr("experimentCollection.xml", "<x/>")
        for j in range(scans):
            zf.writestr(f"Experiment0/RawData{j}.xml", _rawdata_xml(tt, counts))
    return p


def test_synthetic_1d_scan(tmp_path: Path) -> None:
    ds = import_bruker_brml(_make_brml(tmp_path))
    assert_allclose(ds.time, [10.0, 10.5, 11.0, 11.5, 12.0])
    assert_allclose(ds.values[:, 0], [100.0, 250.0, 900.0, 240.0, 110.0])  # last col
    assert ds.labels == ("Intensity",) and ds.units == ("counts",)
    assert ds.metadata["x_column_name"] == "2-Theta"  # the other XRD parsers' spelling
    assert ds.metadata["x_column_unit"] == "deg"  # ° normalized


def test_multiscan_rsm_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="multi-scan"):
        import_bruker_brml(_make_brml(tmp_path, scans=3))


def test_not_a_zip_rejected(tmp_path: Path) -> None:
    p = tmp_path / "bad.brml"
    p.write_text("not a zip")
    assert not is_bruker_brml(p)
    with pytest.raises(ValueError, match="not a ZIP"):
        import_bruker_brml(p)


def test_sniffer_accepts_synthetic(tmp_path: Path) -> None:
    assert is_bruker_brml(_make_brml(tmp_path))


def _damage_central_directory(p: Path, how: str) -> None:
    """Keep the end-of-central-directory record, so ``zipfile.is_zipfile``
    still says yes, but break the central directory ``ZipFile()`` reads."""
    data = bytearray(p.read_bytes())
    cd = data.rfind(b"PK\x01\x02")
    if how == "magic":
        data[cd + 3] = 0  # "Bad magic number for central directory"
    else:  # the UTF-8 flag on a name that is not UTF-8: UnicodeDecodeError
        data[cd + 9] |= 0x08  # general-purpose flag bit 11 (0x0800)
        name_len = int.from_bytes(data[cd + 28 : cd + 30], "little")
        data[cd + 46 : cd + 46 + name_len] = b"\xff" * name_len
    p.write_bytes(bytes(data))


@pytest.mark.parametrize("how", ["magic", "name"])
def test_sniffer_never_raises_on_a_damaged_central_directory(tmp_path: Path, how: str) -> None:
    p = _make_brml(tmp_path)
    _damage_central_directory(p, how)
    assert zipfile.is_zipfile(p)
    assert is_bruker_brml(p) is False
    with pytest.raises(ValueError, match="damaged .brml archive"):
        import_bruker_brml(p)


@pytest.mark.realdata
def test_fairmat_2thomega(corpus_dir: Path) -> None:
    path = corpus_dir / "bruker" / "xrd" / "FAIRmat_2thomega.brml"
    if not path.exists():
        pytest.skip("corpus file missing")
    ds = import_auto(str(path))
    assert len(ds.time) == 2001
    assert ds.time[0] == pytest.approx(44.0) and ds.time[-1] == pytest.approx(48.0)
    assert ds.metadata["x_column_name"] == "2-Theta"  # the other XRD parsers' spelling
    assert np.all(np.diff(ds.time) > 0)  # monotonic 2theta
    assert np.all(ds.values[:, 0] >= 0)
    # the file names field 1 the absorption factor: 29 points sit behind an 8.3x absorber (S19)
    assert ds.labels == ("Intensity",)  # presets and batches match on it
    assert ds.metadata["absorber_factor_range"] == [1.0, 8.3]
    assert ds.metadata["absorber_corrected_points"] == 29
    assert float(ds.values[:, 0].max()) == pytest.approx(495559.8)  # the numbers are as stored


def _absorber_brml(tmp_path: Path, factors: list[float]) -> Path:
    """The synthetic scan with the file's own DataViews naming field 1 the absorption factor."""
    counts = [100.0, 250.0, 900.0, 240.0, 110.0]
    xml = _rawdata_xml([10.0, 10.5, 11.0, 11.5, 12.0], counts)
    rows = "\n".join(
        f"<Datum>1,{f},{10 + 0.5 * i},{5 + 0.25 * i},-0.1,{c * f}</Datum>"
        for i, (c, f) in enumerate(zip(counts, factors, strict=True))
    )
    head, _, tail = xml.partition("</ScanInformation>")
    views = (
        '<DataViews><RawDataView LogicName="MeasuredTime" Start="0" Length="1"/>'
        '<RawDataView LogicName="AbsorptionFactor" Start="1" Length="1"/></DataViews>'
    )
    rest = tail.split("</DataRoute>", 1)[1]
    xml = head + "</ScanInformation>\n" + rows + "\n" + views + "</DataRoute>" + rest
    p = tmp_path / "absorber.brml"
    with zipfile.ZipFile(p, "w") as zf:
        zf.writestr("experimentCollection.xml", "<x/>")
        zf.writestr("Experiment0/RawData0.xml", xml)
    return p


def test_absorber_factor_values_are_not_called_plain_counts(tmp_path: Path) -> None:
    ds = import_bruker_brml(_absorber_brml(tmp_path, [1.0, 1.0, 8.3, 1.0, 1.0]))
    assert ds.labels == ("Intensity",)  # presets and batches match on it
    # the numbers are kept as stored
    assert_allclose(ds.values[:, 0], [100.0, 250.0, 900.0 * 8.3, 240.0, 110.0])
    assert ds.metadata["absorber_factor_range"] == [1.0, 8.3]
    assert ds.metadata["absorber_corrected_points"] == 1
    assert "1 of 5 points" in ds.metadata["notes"][0]


def test_a_scan_that_never_used_its_absorber_stays_counts(tmp_path: Path) -> None:
    ds = import_bruker_brml(_absorber_brml(tmp_path, [1.0] * 5))
    assert ds.labels == ("Intensity",)
    assert "absorber_corrected" not in ds.metadata

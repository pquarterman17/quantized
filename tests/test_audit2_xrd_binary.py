"""BRML / Bruker RAW / Rigaku audit regressions."""

from __future__ import annotations

import struct
import zipfile
from pathlib import Path

import pytest
from numpy.testing import assert_allclose

from quantized.io.bruker_brml import import_bruker_brml
from quantized.io.bruker_raw import import_bruker_raw
from quantized.io.rigaku import import_rigaku_raw


def _brml(tmp_path: Path, axis: str, data: list[str], views: str = "") -> Path:
    xml = (
        '<RawData><DataRoutes><DataRoute RouteFlag="Measured"><ScanInformation><ScanAxes>'
        f"{axis}</ScanAxes></ScanInformation><DataViews>{views}</DataViews>"
        + "".join(f"<Datum>{d}</Datum>" for d in data)
        + "</DataRoute></DataRoutes></RawData>"
    )
    p = tmp_path / "a.brml"
    with zipfile.ZipFile(p, "w") as zf:
        zf.writestr("Experiment0/RawData0.xml", xml)
    return p


def _axis(start: float, stop: float, inc: float, ref: float | None = None) -> str:
    r = "" if ref is None else f"<Reference>{ref}</Reference>"
    return (f'<ScanAxisInfo AxisId="TwoTheta" VisibleName="2Theta" Unit="deg">{r}'
            f"<Start>{start}</Start><Stop>{stop}</Stop><Increment>{inc}</Increment></ScanAxisInfo>")


@pytest.mark.parametrize("bad", ["1,1,11", "1,1,11,x"])
def test_brml_short_or_garbled_row_is_an_error(tmp_path: Path, bad: str) -> None:
    p = _brml(tmp_path, _axis(10, 12, 1), ["1,1,10,500", bad, "1,1,12,700"])
    with pytest.raises(ValueError, match="Datum"):
        import_bruker_brml(p)


@pytest.mark.parametrize("column", [True, False])
def test_brml_relative_axis_adds_reference(tmp_path: Path, column: bool) -> None:
    rows = [f"1,1,{x if column else 0},{c}" for x, c in [(39, 5), (40, 9), (41, 6)]]
    ds = import_bruker_brml(_brml(tmp_path, _axis(-1, 1, 1, ref=40), rows))
    assert_allclose(ds.time, [39, 40, 41])
    assert ds.metadata["start_angle"] == 39 and ds.metadata["end_angle"] == 41


def test_brml_single_detector_frame_is_the_whole_line(tmp_path: Path) -> None:
    views = '<RawDataView Start="2" Length="4"><Recording/></RawDataView>'
    ds = import_bruker_brml(_brml(tmp_path, _axis(-1, 0.5, 0.5, ref=30), ["1,1,5,6,7,8"], views))
    assert_allclose(ds.time, [29, 29.5, 30, 30.5])
    assert_allclose(ds.values[:, 0], [5, 6, 7, 8])


def _bruker_raw(tmp_path: Path, start: float, step: float) -> Path:
    head = bytearray(712)
    head[:8] = b"RAW1.01\x00"
    struct.pack_into("<I", head, 12, 1)
    rng = bytearray(304)
    struct.pack_into("<II", rng, 0, 304, 3)
    struct.pack_into("<d", rng, 16, start)
    struct.pack_into("<d", rng, 176, step)
    p = tmp_path / "b.raw"
    p.write_bytes(bytes(head + rng) + struct.pack("<3f", 1, 2, 3))
    return p


def _rigaku(tmp_path: Path, start: float, step: float, npts: int, n_data: int) -> Path:
    head = bytearray(3158)
    head[:2] = b"FI"
    struct.pack_into("<ffff", head, 2958, 1.0, start, 20.0, step)
    struct.pack_into("<I", head, 3154, npts)
    p = tmp_path / "r.raw"
    p.write_bytes(bytes(head) + struct.pack(f"<{n_data}f", *range(n_data)))
    return p


@pytest.mark.parametrize(("start", "step"), [(10.0, float("nan")), (float("nan"), 0.1)])
def test_non_finite_axis_is_an_error(tmp_path: Path, start: float, step: float) -> None:
    with pytest.raises(ValueError, match="implausible"):
        import_bruker_raw(_bruker_raw(tmp_path, start, step))
    with pytest.raises(ValueError, match="implausible"):
        import_rigaku_raw(_rigaku(tmp_path, start, step, 3, 3))


def test_truncated_rigaku_is_an_error_unless_partial_allowed(tmp_path: Path) -> None:
    p = _rigaku(tmp_path, 10.0, 0.1, 100, 3)
    with pytest.raises(ValueError, match="truncated"):
        import_rigaku_raw(p)
    assert import_rigaku_raw(p, allow_partial=True).values.shape[0] == 3

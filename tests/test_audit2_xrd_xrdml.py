"""XRDML audit regressions: explicit positions, rate units, ragged maps."""

from __future__ import annotations

from pathlib import Path

import pytest
from numpy.testing import assert_allclose

from quantized.io.xrdml import import_xrdml


def _pos(axis: str, *, start: float = 0, end: float = 0, common: float | None = None,
         values: list[float] | None = None) -> str:
    if values is not None:
        body = f"<listPositions>{' '.join(map(str, values))}</listPositions>"
    elif common is not None:
        body = f"<commonPosition>{common}</commonPosition>"
    else:
        body = f"<startPosition>{start}</startPosition><endPosition>{end}</endPosition>"
    return f'<positions axis="{axis}" unit="deg">{body}</positions>'


def _scan(positions: str, counts: list[float], *, tag: str = "counts",
          unit: str = "counts", extra: str = "") -> str:
    return (
        f'<scan status="Completed"><dataPoints>{positions}'
        f"<commonCountingTime>2</commonCountingTime>{extra}"
        f'<{tag} unit="{unit}">{" ".join(map(str, counts))}</{tag}></dataPoints></scan>'
    )


def _write(tmp_path: Path, *scans: str) -> Path:
    p = tmp_path / "a.xrdml"
    p.write_text(f"<xrdMeasurements><xrdMeasurement>{''.join(scans)}"
                 "</xrdMeasurement></xrdMeasurements>")
    return p


def test_list_positions_are_the_1d_abscissa(tmp_path: Path) -> None:
    p = _write(tmp_path, _scan(_pos("2Theta", values=[10, 10.1, 11, 14]), [1, 2, 3, 4]))
    assert_allclose(import_xrdml(p).time, [10, 10.1, 11, 14])


def test_list_positions_of_a_rocking_axis(tmp_path: Path) -> None:
    pos = _pos("2Theta", common=40) + _pos("Omega", values=[19, 19.9, 20, 21])
    assert_allclose(import_xrdml(_write(tmp_path, _scan(pos, [1, 2, 3, 4]))).time,
                    [19, 19.9, 20, 21])


@pytest.mark.parametrize("values", [[10, 11, 12], [10, 11, 12, 13, 14]])
def test_list_positions_length_mismatch_is_an_error(tmp_path: Path, values: list[float]) -> None:
    p = _write(tmp_path, _scan(_pos("2Theta", values=values), [1, 2, 3, 4]))
    with pytest.raises(ValueError, match="listPositions"):
        import_xrdml(p)


def test_attenuation_length_mismatch_is_an_error(tmp_path: Path) -> None:
    scan = _scan(_pos("2Theta", start=10, end=13), [1, 2, 3, 4],
                 extra="<beamAttenuationFactors>5 5</beamAttenuationFactors>")
    with pytest.raises(ValueError, match="beamAttenuationFactors"):
        import_xrdml(_write(tmp_path, scan))


@pytest.mark.parametrize(("intensity", "expected", "unit"),
                         [("cps", [10, 20], "cps"), ("counts", [20, 40], "counts")])
def test_cps_intensities_are_not_divided_twice(
    tmp_path: Path, intensity: str, expected: list[float], unit: str
) -> None:
    scan = _scan(_pos("2Theta", start=10, end=11), [10, 20], tag="intensities", unit="cps")
    ds = import_xrdml(_write(tmp_path, scan), intensity=intensity)
    assert_allclose(ds.values[:, 0], expected)
    assert ds.units == (unit,)


def test_ragged_mesh_is_not_zero_padded(tmp_path: Path) -> None:
    scans = [
        _scan(_pos("2Theta", start=10, end=13) + _pos("Omega", common=om), counts)
        for om, counts in [(5.0, [8, 8, 8, 8]), (5.1, [6, 6]), (5.2, [4, 4, 4, 4])]
    ]
    ds = import_xrdml(_write(tmp_path, *scans), intensity="counts")
    col = ds.values[:, ds.labels.index("Intensity")]
    assert col.size == 10 and col.min() == 4
    assert ds.metadata["map_shape"] is None


def _rate_scan(ct: str = "") -> str:
    return (f'<scan status="Completed"><dataPoints>{_pos("2Theta", start=10, end=11)}{ct}'
            '<intensities unit="cps">10 20</intensities></dataPoints></scan>')


@pytest.mark.parametrize("ct", ["", "<countingTimes>1 2</countingTimes>"])
def test_cps_intensities_need_no_counting_time(tmp_path: Path, ct: str) -> None:
    ds = import_xrdml(_write(tmp_path, _rate_scan(ct)))
    assert_allclose(ds.values[:, 0], [10, 20])
    assert ds.units == ("cps",)


def test_cps_first_scan_without_a_counting_time(tmp_path: Path) -> None:
    timed = _rate_scan("<commonCountingTime>2</commonCountingTime>")
    ds = import_xrdml(_write(tmp_path, _rate_scan(), timed))
    assert_allclose(ds.values[:, 0], [10, 20, 10, 20])
    assert ds.units == ("cps",)


def test_counts_from_cps_without_a_counting_time_is_an_error(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="counting time"):
        import_xrdml(_write(tmp_path, _rate_scan()), intensity="counts")


def test_cps_and_counts_scans_share_one_rate_axis(tmp_path: Path) -> None:
    counted = _scan(_pos("2Theta", start=12, end=13), [20, 40])  # 2 s
    ds = import_xrdml(_write(tmp_path, _rate_scan(), counted))
    assert_allclose(ds.values[:, 0], [10, 20, 10, 20])
    assert ds.units == ("cps",)

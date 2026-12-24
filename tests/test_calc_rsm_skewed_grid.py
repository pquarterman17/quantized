"""Cuts / projections / peak fits on maps whose grid lines are not one angle.

A PIXcel "snapshot" map moves its 2theta window with every frame; a "coupled"
map sweeps omega inside every frame. Both carry ``map_shape``, and grid-line
selection silently read a diagonal of the map (a V-cut through a 1000-count
peak found 3 counts).
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.boxcut import box_cut, box_stats
from quantized.calc.linecut import line_cut, projection
from quantized.calc.qspace import compute_qspace
from quantized.calc.rsm_analyze import rsm_analyze, rsm_grids_from_datastruct
from quantized.datastruct import DataStruct

_TT0, _OM0 = 40.5, 20.4


def _map(tt: np.ndarray, om: np.ndarray, tt0: float = _TT0, om0: float = _OM0) -> DataStruct:
    i = 1000.0 * np.exp(-(((tt - tt0) / 0.15) ** 2) - ((om - om0) / 0.15) ** 2)
    qx, qz = compute_qspace(tt, om, 1.5406)
    cols = [a.ravel() for a in (tt, om, i, qx, qz)]
    return DataStruct.create(
        cols[0],
        np.column_stack(cols),
        labels=["2Theta", "Omega", "Intensity", "Qx", "Qz"],
        units=["deg", "deg", "cps", "Ang^-1", "Ang^-1"],
        metadata={"is2D": True, "map_shape": list(tt.shape), "axis1_name": "Omega"},
    )


def _snapshot() -> DataStruct:
    om = np.linspace(19.0, 21.0, 21)
    tt = np.array([np.linspace(39.0, 41.0, 41) + 2.0 * (o - 20.0) for o in om])
    return _map(tt, np.repeat(om[:, None], 41, axis=1))


def _coupled() -> DataStruct:
    tt = np.repeat(np.linspace(39.0, 41.0, 41)[None, :], 21, axis=0)
    return _map(tt, tt / 2.0 + np.linspace(-1.0, 1.0, 21)[:, None])


def test_snapshot_v_cut_and_projection_follow_two_theta() -> None:
    ds = _snapshot()
    cut = line_cut(ds, direction="v", value=_TT0)
    assert np.nanmax(cut.values[:, 0]) == pytest.approx(1000.0)
    assert cut.time[np.nanargmax(cut.values[:, 0])] == pytest.approx(_OM0)
    proj = projection(ds, axis="pixels")
    assert proj.time[np.nanargmax(proj.values[:, 0])] == pytest.approx(_TT0)
    assert np.nansum(proj.values[:, 0]) == pytest.approx(ds.column("Intensity").sum())


def test_coupled_h_cut_and_projection_follow_omega() -> None:
    ds = _coupled()
    cut = line_cut(ds, direction="h", value=_OM0)
    assert np.nanmax(cut.values[:, 0]) > 800.0  # fixed-omega band, not a swept row
    assert cut.time[np.nanargmax(cut.values[:, 0])] == pytest.approx(_TT0)
    proj = projection(ds, axis="frames")
    assert proj.time[np.nanargmax(proj.values[:, 0])] == pytest.approx(_OM0, abs=0.05)


@pytest.mark.parametrize("ds", [_snapshot(), _coupled()], ids=["snapshot", "coupled"])
def test_box_selects_by_each_points_own_angles(ds: DataStruct) -> None:
    box = box_cut(ds, x_min=40.29, x_max=40.71, y_min=20.19, y_max=20.61)
    tt, om, i = (ds.column(n) for n in ("2Theta", "Omega", "Intensity"))
    inside = (tt >= 40.29) & (tt <= 40.71) & (om >= 20.19) & (om <= 20.61)
    assert box.values[:, 0].sum() == pytest.approx(i[inside].sum())


@pytest.mark.parametrize("ds", [_snapshot(), _coupled()], ids=["snapshot", "coupled"])
def test_peak_angles_come_from_each_points_own_angles(ds: DataStruct) -> None:
    g = rsm_grids_from_datastruct(ds)
    g.pop("intensity_unit")
    peak = rsm_analyze(**g, n_peaks=1)["peaks"][0]
    np.testing.assert_allclose(peak["centre_angle"], [_OM0, _TT0], atol=1e-5)


def test_q_projection_puts_an_off_centre_peak_at_its_own_q() -> None:
    """The old x was each grid column's MEAN Qx (the map-centre omega), so a
    peak away from the centre omega was drawn ~0.08 1/A from where it is."""
    om, tt = np.linspace(64.0, 68.0, 81), np.linspace(75.0, 79.0, 161)
    omg, ttg = np.meshgrid(om, tt, indexing="ij")
    ds = _map(ttg, omg, tt0=77.0, om0=65.0)
    true_qx, true_qz = compute_qspace(77.0, 65.0, 1.5406)
    for axis, true in (("pixels", float(true_qx)), ("frames", float(true_qz))):
        proj = projection(ds, axis=axis, space="q")
        assert proj.time[np.nanargmax(proj.values[:, 0])] == pytest.approx(true, abs=0.02)
        assert proj.metadata["quantity"] == "mean"


def _mesh(n_om: int, om_step: float, n_tt: int, tt_step: float) -> tuple[np.ndarray, np.ndarray]:
    om, tt = 32 + om_step * np.arange(n_om), 64 + tt_step * np.arange(n_tt)
    omg, ttg = np.meshgrid(om, tt, indexing="ij")
    return ttg, omg


@pytest.mark.parametrize("shape", [(21, 0.05, 255, 0.01), (200, 0.01, 20, 0.1)])
@pytest.mark.parametrize("axis", ["pixels", "frames"])
def test_q_projection_of_a_flat_map_is_a_flat_line(
    shape: tuple[int, float, int, float], axis: str
) -> None:
    ttg, omg = _mesh(*shape)
    ds = _map(ttg, omg)
    values = np.array(ds.values)
    values[:, 2] = 7.0
    ds = DataStruct.create(
        ds.time, values, labels=list(ds.labels), units=list(ds.units), metadata=dict(ds.metadata)
    )
    y = projection(ds, axis=axis, space="q").values[:, 0]
    assert np.isfinite(y).all() and y.size >= 8
    np.testing.assert_allclose(y, 7.0)


def test_q_projection_of_a_gaussian_in_qx_keeps_its_width_and_area() -> None:
    ttg, omg = _mesh(81, 0.02, 255, 0.02)
    qx, _ = compute_qspace(ttg, omg, 1.5406)
    centre, sigma = float(np.median(qx)), 0.1 * float(np.ptp(qx))
    ds = _map(ttg, omg)
    values = np.array(ds.values)
    values[:, 2] = np.exp(-0.5 * ((qx.ravel() - centre) / sigma) ** 2)
    ds = DataStruct.create(
        ds.time, values, labels=list(ds.labels), units=list(ds.units), metadata=dict(ds.metadata)
    )
    proj = projection(ds, axis="pixels", space="q")
    x, y = proj.time, proj.values[:, 0]
    area = float(np.trapezoid(y, x))
    mean = float(np.trapezoid(x * y, x)) / area
    width = float(np.sqrt(np.trapezoid((x - mean) ** 2 * y, x) / area))
    assert mean == pytest.approx(centre, abs=0.02 * sigma)
    assert width == pytest.approx(sigma, rel=0.02)
    assert area == pytest.approx(sigma * np.sqrt(2 * np.pi), rel=0.02)


def _points(x: list[float], y: list[float], i: list[float], x_name: str = "2Theta") -> DataStruct:
    return DataStruct.create(
        np.asarray(x),
        np.column_stack([x, y, i]),
        labels=[x_name, "Omega" if x_name == "2Theta" else "Psi", "Intensity"],
        units=["deg", "deg", "cps"],
        metadata={"is2D": True, "axis1_name": "Omega" if x_name == "2Theta" else "Psi"},
    )


def test_rotated_box_stats_are_reported_in_map_coordinates() -> None:
    """They came back in the box's rotated frame: a point at (41, 20) read as
    peak (40.707, 19.293) for a 45 degree box centred on (40, 20)."""
    ds = _points([41.0, 40.0, 41.0], [20.0, 20.0, 20.2], [10.0, 0.0, 0.0])
    st = box_stats(ds, x_min=38, x_max=42, y_min=18, y_max=22, angle=45.0)
    assert (st["peak_x"], st["peak_y"]) == pytest.approx((41.0, 20.0))
    assert (st["centroid_x"], st["centroid_y"]) == pytest.approx((41.0, 20.0))


def test_wrapped_box_centroid_averages_across_the_seam() -> None:
    """Equal intensity at phi 355 and 5 has its centroid at 0, not 180."""
    ds = _points([355.0, 5.0, 180.0], [30.0, 30.0, 30.0], [10.0, 10.0, 0.0], x_name="Phi")
    st = box_stats(ds, x_min=350, x_max=10, y_min=0, y_max=60, wrap="x")
    assert st["centroid_x"] == pytest.approx(0.0, abs=1e-9)
    assert st["peak_x"] == 355.0


@pytest.mark.parametrize(
    ("phi", "weights", "box", "centroid"),
    [
        ([-2, 190, 210], [0, 10, 10], (180, 220), 200.0),  # a small negative excursion
        ([-0.001, 190, 210], [0, 10, 10], (180, 220), 200.0),
        ([0, 190, 210], [0, 10, 10], (180, 220), 200.0),  # 0..360
        ([-180, -175, 175], [0, 10, 10], (170, -170), -180.0),  # -180..180
        ([-180, -20, 40], [0, 10, 10], (-30, 50), 10.0),
        ([-2, 180, 358], [0, 0, 10], (350, 5), 358.0),
    ],
)
def test_wrapped_centroid_is_reported_in_the_axis_convention(
    phi: list[float], weights: list[float], box: tuple[float, float], centroid: float
) -> None:
    ds = _points(phi, [30.0] * 3, weights, x_name="Phi")
    st = box_stats(ds, x_min=box[0], x_max=box[1], y_min=0, y_max=60, wrap="x")
    assert st["centroid_x"] == pytest.approx(centroid, abs=1e-9)


def test_a_single_coupled_frame_cuts_and_projects_as_its_one_line() -> None:
    tt = np.linspace(60.0, 68.0, 201)[None, :]
    ds = _map(tt, tt / 2.0, tt0=64.0, om0=32.0)
    cut = line_cut(ds, direction="h", value=32.0)
    assert cut.time.size == 201 and np.isfinite(cut.values[:, 0]).all()
    assert cut.metadata["cut_fallback"] == "nearest_line"
    proj = projection(ds, axis="frames")
    assert proj.time.size == 1
    assert proj.values[0, 0] == pytest.approx(ds.column("Intensity").sum())


@pytest.mark.parametrize("value", [43.5, 50.0])
def test_a_cut_outside_a_snapshot_map_gives_the_nearest_line_and_says_so(value: float) -> None:
    cut = line_cut(_snapshot(), direction="v", value=value)
    assert cut.time.size == 21 and cut.metadata["cut_fallback"] == "nearest_line"
    assert "(nearest line)" in cut.metadata["cut_label"]
    assert "cut_fallback" not in line_cut(_snapshot(), direction="v", value=40.5).metadata

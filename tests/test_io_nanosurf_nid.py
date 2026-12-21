"""Nanosurf ``.nid`` import: a synthetic file built from known physical curves (so the
checks do not depend on the layout the reader assumes), the refusals, the registry, and
realdata checks on the instrument corpus that use only physics (Z monotonic, equal Z
ranges, flat baseline, the header's own set-point and thermal peak)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.io import registry
from quantized.io.nanosurf_nid import import_nanosurf_nid, is_nanosurf_nid

Curve = tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]  # zf, df, zb (stored), db (stored)
Z_RANGE, D_RANGE = 2.8e-5, 4e-6


def _raw(values: np.ndarray, lo: float, span: float, bits: int) -> np.ndarray:
    ints = np.round((values - lo) / span * 2.0**bits - 2.0 ** (bits - 1))
    return ints.astype("<i4" if bits == 32 else "<i2")


def _section(
    name: str,
    frame: str,
    pts: int,
    lines: int,
    dim: str,
    unit: str,
    lo: float,
    span: float,
    per_line: list[int] | None = None,
    bits: int = 32,
    cur: int | None = None,
) -> list[str]:
    out = [
        f"[{name}]",
        "Version=3",
        f"Points={pts}",
        f"Lines={lines}",
        f"Frame={frame}",
        f"CurLine={lines - 1 if cur is None else cur}",
        "Dim0Name=Z-Axis",
        "Dim0Unit=m",
        f"Dim2Name={dim}",
        f"Dim2Unit={unit}",
        f"Dim2Min={lo!r}",
        f"Dim2Range={span!r}",
    ]
    for k, n in enumerate(per_line or []):
        out.append(f"LineDim{k}Points={n}")
    return [*out, "SaveMode=Binary", f"SaveBits={bits}", "SaveSign=Signed", "SaveOrder=Intel", ""]


def build(
    curves: list[Curve],
    *,
    reverse_bwd: bool = True,
    image_first: bool = False,
    cur_line: int | None = None,
) -> bytes:
    pts = max(max(len(c[0]), len(c[2])) for c in curves)
    nf, nb = [len(c[0]) for c in curves], [len(c[2]) for c in curves]
    n = len(curves)
    sets: list[tuple[list[str], np.ndarray]] = []

    def spec(
        frame: str,
        g: int,
        ch: int,
        dim: str,
        unit: str,
        lo: float,
        span: float,
        arrays: list[np.ndarray],
        counts: list[int],
    ) -> None:
        grid = np.zeros((n, pts), dtype="<i4")
        for i, a in enumerate(arrays):
            grid[i, : len(a)] = _raw(a, lo, span, 32)
        sets.append(
            (
                _section(
                    f"DataSet-{g}:{ch}", frame, pts, n, dim, unit, lo, span, counts, cur=cur_line
                ),
                grid,
            )
        )

    spec("Spec forward", 0, 0, "Deflection", "N", -D_RANGE / 2, D_RANGE, [c[1] for c in curves], nf)
    spec(
        "Spec forward",
        0,
        7,
        "Z-Axis Sensor",
        "m",
        -Z_RANGE / 2,
        Z_RANGE,
        [c[0] for c in curves],
        nf,
    )
    spec(
        "Spec backward",
        1,
        0,
        "Deflection",
        "N",
        -D_RANGE / 2,
        D_RANGE,
        [c[3] if not reverse_bwd else c[3][::-1] for c in curves],
        nb,
    )
    spec(
        "Spec backward",
        1,
        7,
        "Z-Axis Sensor",
        "m",
        -Z_RANGE / 2,
        Z_RANGE,
        [c[2] if not reverse_bwd else c[2][::-1] for c in curves],
        nb,
    )
    img = np.arange(16, dtype="<i2").reshape(4, 4)
    image = (
        _section("DataSet-2:1", "Scan forward", 4, 4, "Z-Axis", "m", -1e-6, 2e-6, bits=16),
        img,
    )
    if image_first:
        sets.insert(0, image)
    else:
        sets.append(image)
    head = [
        "[DataSet]",
        "Version=2",
        "",
        "[DataSet-Info]",
        "Date=10-12-2020",
        "Setpoint=10nN",
        "Cantilever type=Test",
        "",
        "[DataSet\\Calibration\\Cantilever]",
        "Prop0=D[2.5]*[N/m]",
        "",
    ]
    text = "\r\n".join(head + [ln for s, _ in sets for ln in s]) + "\r\n#!"
    return text.encode("latin-1") + b"".join(a.tobytes() for _, a in sets)


def physical_curve(rng: np.random.Generator, nf: int, nb: int, z0: float = -2e-6) -> Curve:
    """Approach: flat baseline then a 2.5 N/m contact ramp; retract: same ramp, an adhesion
    dip of 8 nN. Z rises toward the surface (nm scale in metres)."""
    z_contact, z_end = z0 + 1.0e-6, z0 + 1.1e-6
    zf = np.linspace(z0, z_end, nf)
    zb = np.linspace(z_end, z0, nb)  # time order: from the surface outward

    def force(z: np.ndarray, dip: float) -> np.ndarray:
        ramp = 2.5 * np.clip(z - z_contact, 0, None)
        well = -dip * np.exp(-(((z - z_contact + 2e-8) / 3e-8) ** 2)) * (z < z_contact + 5e-8)
        return ramp + well + rng.normal(0, 3e-11, z.size)

    return zf, force(zf, 0.0), zb, force(zb, 8e-9)


@pytest.fixture
def curves() -> list[Curve]:
    rng = np.random.default_rng(3)
    return [physical_curve(rng, 400 - 17 * k, 420, -2e-6 + 1e-8 * k) for k in range(5)]


def test_curves_come_back_in_time_order_in_nm_and_nn(tmp_path: Path, curves: list[Curve]) -> None:
    p = tmp_path / "x.nid"
    p.write_bytes(build(curves))
    ds = import_nanosurf_nid(p)
    assert list(ds.labels[:4]) == ["Z sensor 1", "Deflection 1", "Z sensor 2", "Deflection 2"]
    assert list(ds.units[:2]) == ["nm", "nN"]
    assert ds.values.shape == (820, 10)  # 400 + 420 points at most, shorter curves padded
    for k, (zf, df, zb, db) in enumerate(curves):
        z, d = ds.values[:, 2 * k], ds.values[:, 2 * k + 1]
        n = len(zf) + len(zb)
        assert np.isfinite(z[:n]).all() and np.isnan(z[n:]).all()
        np.testing.assert_allclose(z[:n], np.concatenate([zf, zb]) * 1e9, atol=1e-3)
        np.testing.assert_allclose(d[:n], np.concatenate([df, db]) * 1e9, atol=1e-3)
        t = len(zf)
        assert z[t - 1] == pytest.approx(
            z[t], abs=0.2 * np.ptp(z[:n]) * 1e-2 + 1
        )  # meet at the turn
    assert ds.metadata["nanosurf_spring_constant"] == "2.5 N/m"
    assert ds.metadata["parser_name"] == "import_nanosurf_nid"


def test_backward_line_stored_in_time_order_is_not_reversed(
    tmp_path: Path, curves: list[Curve]
) -> None:
    p = tmp_path / "x.nid"
    p.write_bytes(build(curves, reverse_bwd=False))
    ds = import_nanosurf_nid(p)
    zf, _, zb, _ = curves[0]
    np.testing.assert_allclose(
        ds.values[: len(zf) + len(zb), 0], np.concatenate([zf, zb]) * 1e9, atol=1e-3
    )


def test_an_image_before_the_spectra_shifts_the_offsets(
    tmp_path: Path, curves: list[Curve]
) -> None:
    a, b = tmp_path / "a.nid", tmp_path / "b.nid"
    a.write_bytes(build(curves))
    b.write_bytes(build(curves, image_first=True))
    np.testing.assert_array_equal(import_nanosurf_nid(a).values, import_nanosurf_nid(b).values)


def test_unacquired_lines_are_left_out(tmp_path: Path, curves: list[Curve]) -> None:
    p = tmp_path / "x.nid"
    p.write_bytes(build(curves, cur_line=2))
    ds = import_nanosurf_nid(p)
    assert ds.values.shape[1] == 6


def test_forward_and_backward_that_do_not_meet_are_refused(tmp_path: Path) -> None:
    rng = np.random.default_rng(1)
    zf, df, zb, db = physical_curve(rng, 300, 300)
    bad = [(zf, df, zb[::-1] - 5e-7, db)]  # time order cut away from the turn
    p = tmp_path / "x.nid"
    p.write_bytes(build(bad, reverse_bwd=False))
    with pytest.raises(ValueError, match="meet at the turn"):
        import_nanosurf_nid(p)


def test_array_sizes_that_do_not_add_up_are_refused(tmp_path: Path, curves: list[Curve]) -> None:
    p = tmp_path / "x.nid"
    p.write_bytes(build(curves)[:-9])
    with pytest.raises(ValueError, match="layout is not the one"):
        import_nanosurf_nid(p)


def test_images_only_is_refused_with_a_pointer_to_fermiviewer(tmp_path: Path) -> None:
    img = np.arange(16, dtype="<i2").reshape(4, 4)
    sec = _section("DataSet-0:1", "Scan forward", 4, 4, "Z-Axis", "m", -1e-6, 2e-6, bits=16)
    text = "\r\n".join(["[DataSet]", "Version=2", "", *sec]) + "\r\n#!"
    p = tmp_path / "img.nid"
    p.write_bytes(text.encode() + img.tobytes())
    with pytest.raises(ValueError, match="FermiViewer"):
        import_nanosurf_nid(p)


def test_not_a_nid_and_registry(tmp_path: Path, curves: list[Curve]) -> None:
    junk = tmp_path / "junk.nid"
    junk.write_bytes(b"hello")
    assert not is_nanosurf_nid(junk)
    with pytest.raises(ValueError, match="not a Nanosurf"):
        registry.import_auto(junk)
    p = tmp_path / "x.nid"
    p.write_bytes(build(curves))
    assert registry.import_auto(p).metadata["parser_name"] == "import_nanosurf_nid"
    assert registry.is_recognised_data_name("x.nid")


def test_force_tool_reads_the_imported_curve(tmp_path: Path, curves: list[Curve]) -> None:
    from quantized.calc.force_curve import ForceSettings, analyze_force_curve
    from quantized.calc.force_input import build_branches

    p = tmp_path / "x.nid"
    p.write_bytes(build(curves))
    ds = import_nanosurf_nid(p)
    z, y = ds.values[:, 0], ds.values[:, 1]
    ok = np.isfinite(z)
    cols = build_branches(z[ok], y[ok], layout="trace")
    res = analyze_force_curve(
        cols.approach, cols.retract, ForceSettings(z_unit="nm", defl_unit="nN", spring_constant=2.5)
    )
    assert res.q["adhesion_force"].value == pytest.approx(8.0, rel=0.1)
    assert res.q["contact_slope"].value == pytest.approx(1.0, rel=0.03)  # nN/nm / k, hard contact


# -- realdata: only physics, none of it uses the layout -------------------------------------


@pytest.mark.realdata
def test_corpus_spectroscopy_obeys_the_physics(corpus_dir: Path) -> None:
    f = corpus_dir / "nanosurf" / "afm" / "nsfopen_spectroscopy.nid"
    if not f.exists():
        pytest.skip("Nanosurf corpus absent")
    ds = import_nanosurf_nid(f)
    assert ds.values.shape[1] == 200  # 100 curves, Z and deflection each
    for k in range(100):
        z, d = ds.values[:, 2 * k], ds.values[:, 2 * k + 1]
        ok = np.isfinite(z)
        z, d = z[ok], d[ok]
        t = int(np.argmax(z))
        assert (np.diff(z[: t + 1]) > 0).all()  # approach: Z rises monotonically
        assert (np.diff(z[t:]) < 0).mean() > 0.99
        if k:  # the first ramp starts from further away
            assert np.ptp(z[t:]) == pytest.approx(np.ptp(z[: t + 1]), rel=0.05)
        assert abs(np.median(d[: len(d) // 8])) < 1.0  # flat baseline, nN
        assert d.max() == pytest.approx(272.4, rel=0.02)  # the header's stop force, nN
        assert -40 < d.min() < 0  # adhesion dip, nN
        assert -3000 < z.min() and z.max() < 0  # nm
    assert len(ds.time) == 2048


@pytest.mark.realdata
def test_corpus_thermal_peak_matches_its_header(corpus_dir: Path) -> None:
    f = corpus_dir / "nanosurf" / "afm" / "nsfopen_thermal.nid"
    if not f.exists():
        pytest.skip("Nanosurf corpus absent")
    ds = import_nanosurf_nid(f)
    fit = ds.values[:, 1]
    i = int(np.argmax(fit))
    assert ds.time[i] == pytest.approx(179.8e3, rel=2e-3)  # header: Frequency 179.8kHz
    assert fit[i] == pytest.approx(772e-15, rel=0.02)  # header: Peak Value 772 fm/sqrt(Hz)
    assert ds.time[1] - ds.time[0] == pytest.approx(38.147, rel=1e-4)  # header: Resolution


@pytest.mark.realdata
@pytest.mark.parametrize("name", ["MoS2", "SBS-PMMA", "circles", "grid", "sapphire"])
def test_corpus_images_are_refused(corpus_dir: Path, name: str) -> None:
    f = corpus_dir / "nanosurf" / "afm" / f"nsfopen_{name}.nid"
    if not f.exists():
        pytest.skip("Nanosurf corpus absent")
    with pytest.raises(ValueError, match="FermiViewer"):
        import_nanosurf_nid(f)

"""Combine scans on real instrument files (copied, never committed): a real XRR
scan split into ranges with different count times and re-noised, and a reduced
neutron file split into overlapping ranges. Skipped when the corpus is absent."""

from __future__ import annotations

import shutil
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.combine_scans import Options, ScanInput, combine
from quantized.io.ncnr import import_ncnr_refl
from quantized.io.xrdml import import_xrdml

_ROOTS = [p / "test-data" for p in Path(__file__).resolve().parents if (p / "test-data").is_dir()]
CORPUS = _ROOTS[0] if _ROOTS else Path("missing")
XRR = CORPUS / "panalytical" / "xrd" / "epytaxy_xrr.xrdml"
NR = CORPUS / "ncnr" / "reflectometry" / "NR_Nickelate" / "raw_data" / "nickelate_dfs03.refl"

pytestmark = [pytest.mark.realdata]


@pytest.mark.skipif(not XRR.exists(), reason="corpus file not present")
def test_real_xrr_split_in_three_count_times_and_renoised(tmp_path: Path) -> None:
    """epytaxy_xrr.xrdml (PANalytical, 375 points, cps at 9.5 s): split into three overlapping
    ranges counted for 2, 8 and 30 s, Poisson-renoised from the file's own rates; the joined
    curve must agree with the file's rates within its own error bars."""
    local = tmp_path / XRR.name
    shutil.copy(XRR, local)
    ds = import_xrdml(local, intensity="cps")
    assert ds.metadata["counting_time"] == pytest.approx(9.5)
    x, rate = np.asarray(ds.time), ds.values[:, 0]
    n = x.size
    cuts = [(0, 140, 2.0), (110, 260, 8.0), (230, n, 30.0)]
    chis = []
    for seed in range(30):
        rng = np.random.default_rng(seed)
        scans = [
            ScanInput(f"r{i}", x[a:b], rng.poisson(rate[a:b] * t).astype(float), exposure=t)
            for i, (a, b, t) in enumerate(cuts)
        ]
        r = combine(scans, [], Options())
        jx, jy, je = (np.asarray(r[k]) for k in ("x", "y", "err"))
        truth = np.interp(jx, x, rate)
        chis.append(float(np.mean(((jy - truth) / je) ** 2)))
        assert all(s["scaleSource"] in ("reference", "fitted") for s in r["scans"])
    assert 0.8 < float(np.mean(chis)) < 1.5


@pytest.mark.skipif(not NR.exists(), reason="corpus file not present")
def test_real_reduced_neutron_file_joins_as_measured_points(tmp_path: Path) -> None:
    """A reduced reflectivity file carries its uncertainty and needs no count time: split into
    two overlapping ranges, the join reproduces the file and never gives a larger error."""
    local = tmp_path / NR.name
    shutil.copy(NR, local)
    ds = import_ncnr_refl(local)
    q, r, dr = np.asarray(ds.time), ds.values[:, 0], ds.values[:, 1]
    ok = np.isfinite(r) & np.isfinite(dr) & (dr > 0)
    q, r, dr = q[ok], r[ok], dr[ok]
    h = q.size // 2
    a = ScanInput("a", q[: h + 8], r[: h + 8], y_unit="rate", err=dr[: h + 8], scale=1.0)
    b = ScanInput("b", q[h - 8 :], r[h - 8 :], y_unit="rate", err=dr[h - 8 :], scale=1.0)
    out = combine([a, b], [], Options())
    jx, jy, je = (np.asarray(out[k]) for k in ("x", "y", "err"))
    assert jx.size == q.size
    np.testing.assert_allclose(jy, r, rtol=1e-9)
    assert np.all(je <= dr * (1 + 1e-9))
    assert float(je[h - 8 : h + 8].max()) < float(dr[h - 8 : h + 8].max())

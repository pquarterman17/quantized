"""Force curves from the instrument corpus, each against a separate numpy
estimate made from the raw numbers (a fixed far-end baseline, a hand-picked
contact range): the tool must land inside its own stated error of it, or inside
the stated spread of the baseline choice."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.calc.force_curve import ForceSettings, analyze_force_curve
from quantized.calc.force_header import header_hints
from quantized.calc.force_input import build_branches
from quantized.io.registry import import_auto

pytestmark = pytest.mark.realdata


def test_wsxm_five_curves_sensitivity_and_contact_match_a_line_fit(corpus_dir: Path) -> None:
    ds = import_auto(
        corpus_dir
        / "wsxm"
        / "afm"
        / "pycroscopy_WSxM1DReader_spectrocurve_0001_Normalforce.f.curves"
    )
    v, zx = np.asarray(ds.values), np.asarray(ds.time)
    k = header_hints(ds.metadata)["spring_constant"].value
    assert k == pytest.approx(5.33904)
    for i in range(5):
        fw, bw = v[:, 2 * i], v[:, 2 * i + 1]
        sel = zx > 8  # the straight contact part, chosen by eye
        slope, icpt = np.polyfit(zx[sel], fw[sel], 1)
        base = fw[:40].mean()
        r = analyze_force_curve(
            (zx, fw),
            (zx, bw),
            ForceSettings(
                defl_unit="V", spring_constant=k, sensitivity_from_contact=True, time_ordered=False
            ),
        )
        assert r.q["sensitivity"].value == pytest.approx(1 / slope, rel=0.01)
        assert r.q["contact_point"].value == pytest.approx((base - icpt) / slope, abs=0.5)
        adh_v = bw[:40].mean() - bw.min()
        adh = r.q["adhesion_force"]
        assert adh.unit == "nN"
        assert adh.value == pytest.approx(
            adh_v / slope * k, abs=max(3 * adh.error, 0.05 * adh.value)
        )


def test_wsxm_without_a_sensitivity_stays_in_volts(corpus_dir: Path) -> None:
    ds = import_auto(
        corpus_dir
        / "wsxm"
        / "afm"
        / "pycroscopy_WSxM1DReader_spectrocurve_0001_Normalforce.f.curves"
    )
    v, zx = np.asarray(ds.values), np.asarray(ds.time)
    r = analyze_force_curve(
        (zx, v[:, 0]),
        (zx, v[:, 1]),
        ForceSettings(defl_unit="V", spring_constant=5.34, time_ordered=False),
    )
    assert (
        r.unit == "V"
        and r.q["adhesion_force"].unit == "V"
        and all(b.force is None for b in r.branches)
    )


def test_asylum_ibw_reads_its_calibration_and_finds_no_pulloff(corpus_dir: Path) -> None:
    ds = import_auto(corpus_dir / "asylum" / "afm" / "pycroscopy_IgorIBWReader_ForceCurve.ibw")
    h = header_hints(ds.metadata)
    assert h["spring_constant"].value == pytest.approx(0.018189) and h[
        "sensitivity"
    ].value == pytest.approx(100.0)
    v = np.asarray(ds.values)
    cols = build_branches(v[:, 2], v[:, 1])
    r = analyze_force_curve(
        cols.approach,
        cols.retract,
        ForceSettings(z_unit="m", defl_unit="m", spring_constant=0.018189),
    )
    assert (
        r.q["adhesion_force"].value is None
    )  # the retract dips 0.009 nN, under 5 sigma of 0.002 nN
    # contact slope against a plain fit of the last third of the rise
    z, y = v[:225, 2] * 1e9, v[:225, 1] * 1e9
    rel = y - np.median(y[:150])
    sel = (rel > 0.25 * rel.max()) & (rel < 0.9 * rel.max()) & (np.arange(225) > 150)
    assert r.q["contact_slope"].value == pytest.approx(np.polyfit(z[sel], rel[sel], 1)[0], rel=0.05)
    assert any("as fast as Z moves" in w for w in r.warnings)  # slope above 1 is impossible: say so


def test_bruker_force_curve_with_header_calibration(corpus_dir: Path) -> None:
    path = corpus_dir / "bruker" / "afm" / "pycroscopy_BrukerReader_ForceCurve_Sapphire_TAP525.001"
    ds = import_auto(path)
    h = header_hints(ds.metadata)
    v = np.asarray(ds.values)
    cols = build_branches(v[:, 1], v[:, 0])
    r = analyze_force_curve(
        cols.approach,
        cols.retract,
        ForceSettings(
            defl_unit="V",
            spring_constant=h["spring_constant"].value,
            sensitivity=h["sensitivity"].value,
        ),
    )
    raw = path.read_bytes()
    ret = np.frombuffer(raw, "<i2", 512, 40960 + 1024).astype(float) * 0.000375
    depth_nn = (ret[-150:].mean() - ret.min()) * 72.76923 * 90.0  # a far-end mean baseline, by hand
    adh = r.q["adhesion_force"]
    # the retract tail recovers slowly: the baseline choice moves the depth; the error covers it
    assert abs(adh.value - depth_nn) < 2 * adh.error  # the window spread is in the error
    assert r.q["contact_point"].value is not None

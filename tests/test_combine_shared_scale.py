"""Combine scans, one scale per scan for all cross sections (``Options.shared_scale``).

Beam, slits, attenuator and monitor of a scan are the same for ++ and --, so
separate factors differ only by noise and put a false step into the spin
asymmetry.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.combine_pts import Options, ScanInput, prepare
from quantized.calc.combine_scale import fit_scale, fit_shared
from quantized.calc.combine_scans import combine, combine_by_curve

F_TRUE = 4.0  # the second scan counted at a quarter of the first one's effective beam
T1, T2 = 1.0, 3.0
X1 = np.round(np.arange(0.0, 2.01, 0.1), 3)
X2 = np.round(np.arange(1.0, 3.01, 0.1), 3)
SECTIONS = {"++": 1.0, "--": 0.35}


def _mu(x: np.ndarray[Any, Any], curve: str) -> np.ndarray[Any, Any]:
    return np.asarray(SECTIONS[curve] * 600.0 * np.exp(-1.2 * x), dtype=float)


def _scans(rng: np.random.Generator, bg: float = 0.0) -> list[ScanInput]:
    out = []
    for curve in SECTIONS:
        for k, (x, t, f) in enumerate(((X1, T1, 1.0), (X2, T2, F_TRUE))):
            y = rng.poisson((_mu(x, curve) / f + bg) * t).astype(float)
            out.append(ScanInput(f"scan {k + 1}", x, y, exposure=t, curve=curve, scan=k))
    return out


def _asymmetry_step(res: dict[str, dict[str, Any]]) -> float:
    """How far scan 2's scaling moves the spin asymmetry against its own, unscaled one."""
    up, down = (res[c]["scans"][1]["scale"] for c in SECTIONS)
    a, b = _mu(X2, "++"), _mu(X2, "--")
    return float(np.mean((up * a - down * b) / (up * a + down * b) - (a - b) / (a + b)))


def test_the_shared_scale_is_unbiased_its_error_is_honest_and_the_asymmetry_has_no_step() -> None:
    rng = np.random.default_rng(7)
    pulls, factors, shared_steps, own_steps = [], [], [], []
    for _ in range(300):
        scans = _scans(rng)
        res = combine_by_curve(scans, [], Options(shared_scale=True))
        up, down = (res[c]["scans"][1] for c in SECTIONS)
        assert (up["scale"], up["scaleErr"]) == (down["scale"], down["scaleErr"])
        factors.append(up["scale"])
        pulls.append((up["scale"] - F_TRUE) / up["scaleErr"])
        shared_steps.append(_asymmetry_step(res))
        own_steps.append(_asymmetry_step(combine_by_curve(scans, [], Options())))
    assert abs(float(np.mean(factors)) / F_TRUE - 1) < 0.01
    assert 0.9 < float(np.std(pulls)) < 1.1
    assert max(abs(s) for s in shared_steps) < 1e-12
    assert float(np.std(own_steps)) > 0.01  # separate factors: a step of pure noise


def _pts(scans: list[ScanInput], curve: str) -> Any:
    return [prepare(s, [], Options())[0] for s in scans if s.curve == curve]


def test_without_background_it_is_the_ratio_of_all_pooled_counts_and_swaps_to_the_inverse() -> None:
    scans = _scans(np.random.default_rng(3))
    pairs = [tuple(_pts(scans, c)) for c in SECTIONS]
    opt = Options(min_snr=0.0, max_shift_bias=1e9)
    f, err, infos = fit_shared(pairs, opt)
    shared_x = [np.intersect1d(X1, X2) for _ in SECTIONS]
    na = sum(float(np.sum(a.n[np.isin(a.x, x)])) for (a, _), x in zip(pairs, shared_x, strict=True))
    nb = sum(float(np.sum(b.n[np.isin(b.x, x)])) for (_, b), x in zip(pairs, shared_x, strict=True))
    assert f is not None
    assert f == pytest.approx((na / T1) / (nb / T2), rel=1e-6)
    assert err == pytest.approx(f * np.sqrt(1 / na + 1 / nb), rel=1e-3)
    assert [i["nPairs"] for i in infos] == [11, 11]
    swapped, _, _ = fit_shared([(b, a) for a, b in pairs], opt)
    assert swapped == pytest.approx(1 / f, rel=1e-6)


def test_measured_data_share_one_gaussian_fit() -> None:
    scans = []
    for curve in SECTIONS:
        for k, (x, f) in enumerate(((X1, 1.0), (X2, F_TRUE))):
            y = _mu(x, curve) / f
            scans.append(ScanInput("abc"[k], x, y * (1.02 if curve == "--" and k else 1.0),
                                   err=0.01 * y, curve=curve, scan=k))
    res = combine_by_curve(scans, [], Options(shared_scale=True))
    own = combine_by_curve(scans, [], Options())
    shared = res["++"]["scans"][1]
    a, b = (own[c]["scans"][1] for c in SECTIONS)
    assert b["scale"] < shared["scale"] < a["scale"]
    assert shared["scale"] == res["--"]["scans"][1]["scale"]
    assert shared["scaleErr"] < min(a["scaleErr"], b["scaleErr"])
    assert res["--"]["seams"][0]["fittedOn"] == ["++", "--"]
    assert any("fitted on ++ and --" in n for n in res["++"]["notes"])


def test_a_weak_cross_section_gets_the_scale_and_a_missing_one_has_no_points() -> None:
    scans = _scans(np.random.default_rng(5))
    weak = scans[3]
    weak.y = np.where(np.arange(weak.y.size) < 2, weak.y, 0.0)
    res = combine_by_curve(scans, [], Options(shared_scale=True, min_snr=3.0))
    assert res["--"]["scans"][1]["scaleSource"] == "fitted"
    weak.x, weak.y = np.empty(0), np.empty(0)
    res = combine_by_curve(scans, [], Options(shared_scale=True))
    assert res["++"]["scans"][1]["scaleSource"] == "fitted"
    assert res["--"]["order"] == [0]
    assert max(res["--"]["x"]) == pytest.approx(2.0)


def test_one_curve_and_the_switch_off_are_todays_numbers() -> None:
    scans = _scans(np.random.default_rng(11), bg=4.0)
    one = [s for s in scans if s.curve == "++"]
    opt = Options(shared_scale=True)
    assert repr(combine_by_curve(one, [], opt)["++"]) == repr(combine(one, [], Options()))
    off = combine_by_curve(scans, [], Options())
    assert repr(off["++"]) == repr(combine(one, [], Options()))
    ref, p = _pts(scans, "++")
    assert off["++"]["scans"][1]["scale"] == fit_scale(ref, p, Options())[0]


def test_a_typed_scale_serves_every_curve_and_inputs_must_say_their_scan() -> None:
    scans = _scans(np.random.default_rng(2))
    scans[1].scale = scans[3].scale = 3.5
    res = combine_by_curve(scans, [], Options(shared_scale=True))
    assert [res[c]["scans"][1]["scale"] for c in SECTIONS] == [3.5, 3.5]
    scans[3].scale = None
    with pytest.raises(ValueError, match="typed scales differ"):
        combine_by_curve(scans, [], Options(shared_scale=True))
    scans[3].scan = None
    with pytest.raises(ValueError, match="which scan"):
        combine_by_curve(scans, [], Options(shared_scale=True))


@pytest.mark.parametrize("points", [1, 2])
def test_too_few_offset_points_on_a_slope_are_not_fitted_however_many_curves(points: int) -> None:
    scans = []
    for curve, height in SECTIONS.items():
        first = np.arange(1.0, 2.0001, 0.1)
        second = 2.0 - 0.1 * (points - 1) + 0.04 + 0.1 * np.arange(8)
        for k, x in enumerate((first, second)):
            y = height * 1e6 * x**-4.0
            scans.append(ScanInput("ab"[k], x, y, exposure=1.0, curve=curve, scan=k))
    res = combine_by_curve(scans, [], Options(shared_scale=True))
    for curve in SECTIONS:
        assert res[curve]["scans"][1]["scaleSource"] == "none"
        assert res[curve]["seams"][0]["nSlopeDropped"] == points


def test_every_curve_reports_the_whole_chain_also_where_it_has_no_points() -> None:
    rng = np.random.default_rng(4)
    scans = []
    for curve in SECTIONS:
        for k, x in enumerate((X1, X2, np.round(np.arange(2.0, 4.01, 0.1), 3))):
            y = rng.poisson(_mu(x, curve)).astype(float)
            scans.append(ScanInput("abc"[k], x, y, exposure=1.0, curve=curve, scan=k))
    for gap in (0, 1):
        blank = [ScanInput(**{**s.__dict__, "x": np.empty(0), "y": np.empty(0)})
                 if (s.curve, s.scan) == ("++", gap) else s for s in scans]
        res = combine_by_curve(blank, [], Options(shared_scale=True))
        up, down = res["++"], res["--"]
        assert up["allScans"] == down["allScans"]
        assert [s["name"] for s in up["allScans"]] == ["a", "b", "c"]
        assert [s["between"] for s in up["seams"]] == [["a", "b"], ["b", "c"]]
        assert (up["reference"], down["reference"]) == ("a", "a")
        assert len(up["scans"]) == 2

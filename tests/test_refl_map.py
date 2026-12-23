"""Reflectivity from a low-angle detector map: importer metadata, the ridge, the background, the
errors, the checks and the refusals, on simulated maps written as XRDML and read by the real
importer (``_refl_map_sim``: layouts mesh / snapshot / coupled, schemas 1 and 2, with
attenuator, slits, uneven
channels, dead and hot channels, bent sample, drifting background)."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _refl_map_proof import _truth_model, run_seed
from _refl_map_sim import LAM, Truth, simulate
from quantized.app import create_app
from quantized.calc.refl_map_extract import MapOptions, extract_reflectivity
from quantized.calc.refl_map_strips import Strip, read_strips
from quantized.datastruct import DataStruct
from quantized.io.xrdml import import_xrdml

T = Truth()


def build(tmp_path: Path, seed: int = 1, **kw: Any) -> DataStruct:
    simulate(tmp_path / "m.xrdml", seed, T, **kw)
    return import_xrdml(tmp_path / "m.xrdml")


def opts(**kw: Any) -> MapOptions:
    base: dict[str, Any] = {
        "incident_rate": T.i0,
        "footprint": True,
        "beam_width": T.beam_width,
        "sample_length": T.sample_length,
    }
    return MapOptions(**{**base, **kw})


@pytest.fixture(scope="module")
def base_map(tmp_path_factory: pytest.TempPathFactory) -> DataStruct:
    return build(tmp_path_factory.mktemp("base"))


@pytest.fixture(scope="module")
def base_result(base_map: DataStruct) -> tuple[DataStruct, dict[str, Any]]:
    return extract_reflectivity(base_map, opts())


def zscores(cur: DataStruct, det: dict[str, Any], min_theta: float = 0.6) -> np.ndarray:
    v = np.asarray(cur.values)
    model = _truth_model(T, np.asarray(cur.time), v[:, 2])
    z = (v[:, 0] - model) / v[:, 1]
    return z[v[:, 3] >= min_theta]


# ---- importer ---------------------------------------------------------------------------------


def test_importer_keeps_detector_and_slits(base_map: DataStruct) -> None:
    md = base_map.metadata
    assert md["detector_name"] == "PIXcel3D 2x2 detector"
    assert md["detector_mode"] == "Scanning line"
    assert md["detector_active_channels_equatorial"] == 255
    assert md["detector_pitch_mm"] == pytest.approx(0.055)
    assert md["incident_radius_mm"] == 240.0 and md["diffracted_radius_mm"] == 240.0
    assert md["divergence_slit_height_mm"] == pytest.approx(0.0524)
    assert md["divergence_slit_angle_deg"] == pytest.approx(0.03, rel=0.01)
    assert md["detector_phd_lower"] == 25.0


def test_absent_fields_stay_absent(tmp_path: Path) -> None:
    md = build(tmp_path, slits=False, attenuate=False, schema=1).metadata
    assert not any(k.startswith("divergence_slit") for k in md)
    assert "attenuation_factors" not in md  # no attenuator in the file, nothing invented
    assert "anti_scatter_slit_height_mm" not in md


def test_attenuation_survives_into_maps(base_map: DataStruct) -> None:
    att = np.asarray(base_map.metadata["attenuation_factors"])
    assert att.size == base_map.values.shape[0] and att.max() > 1.0


def test_one_dimensional_scan_gets_no_detector_keys() -> None:
    fx = Path(__file__).parent / "fixtures" / "xrdml_la2nio4.xrdml"
    assert "detector_name" not in import_xrdml(fx).metadata


@pytest.mark.realdata
def test_corpus_wide_angle_map_is_refused_in_plain_words(corpus_dir: Path) -> None:
    f = corpus_dir / "panalytical" / "xrd" / "xrayutilities_rsm_pixcel.xrdml"
    if not f.exists():
        pytest.skip("corpus not available")
    ds = import_xrdml(f)
    assert ds.metadata["detector_name"]  # the importer now keeps it
    with pytest.raises(ValueError, match="wide-angle"):
        extract_reflectivity(ds)


# ---- ridge, offset, Q -------------------------------------------------------------------------


def test_offset_estimated_reported_not_applied(
    base_result: tuple[DataStruct, dict[str, Any]],
) -> None:
    cur, det = base_result
    r = det["ridge"]
    assert abs(r["theta_offset_deg"] - T.theta_offset) < 0.0005
    assert 0 < r["theta_offset_err_deg"] < 0.0005
    assert r["applied_theta_offset_deg"] == 0.0
    theta = np.asarray(cur.values)[:, 3]
    assert np.allclose(np.asarray(cur.time), 4 * math.pi * np.sin(np.radians(theta)) / LAM)


def test_estimated_offset_is_applied_only_when_asked(
    base_map: DataStruct, base_result: Any
) -> None:
    _, det = base_result
    cur2, det2 = extract_reflectivity(base_map, opts(use_estimated_offset=True))
    assert det2["ridge"]["applied_theta_offset_deg"] == pytest.approx(
        det["ridge"]["theta_offset_deg"]
    )
    cur3, _ = extract_reflectivity(base_map, opts(theta_offset=0.02))
    assert np.asarray(cur3.values)[0, 3] == pytest.approx(0.05 + 0.02)
    assert np.asarray(cur2.time)[0] > np.asarray(base_result[0].time)[0]


# ---- errors -----------------------------------------------------------------------------------


def test_errors_cover_the_truth(base_result: tuple[DataStruct, dict[str, Any]]) -> None:
    z = zscores(*base_result)
    assert abs(float(np.mean(z))) < 0.2
    assert 0.85 < float(np.std(z)) < 1.25
    assert 0.6 < float(np.mean(np.abs(z) < 1)) < 0.78


def test_negative_net_is_kept_with_its_error(
    base_result: tuple[DataStruct, dict[str, Any]],
) -> None:
    v = np.asarray(base_result[0].values)
    assert (v[:, 0] < 0).any()
    assert (v[:, 1] > 0).all() and np.isfinite(v[:, 1]).all()


def test_zero_counts_have_the_error_of_one_count(tmp_path: Path) -> None:
    t = Truth(i0=2.0e3)
    simulate(tmp_path / "z.xrdml", 2, t, dark=0.0, diffuse=0.0, yoneda=0.0, direct_beam=False)
    ds = import_xrdml(tmp_path / "z.xrdml")
    cur, det = extract_reflectivity(ds, MapOptions(incident_rate=t.i0))
    v = np.asarray(cur.values)
    assert (v[:, 1] > 0).all()
    quiet = [a for a in det["angles"] if a["included"] and a["counts_band"] == 0]
    assert quiet and all(a["err"] > 0 for a in quiet)


def test_attenuator_and_time_enter_the_error(base_map: DataStruct) -> None:
    ss = read_strips(base_map)
    s = max(ss.strips, key=lambda x: x.atten[0])
    assert s.atten[0] > 1.0
    assert np.allclose(
        s.counts, np.round(s.counts)
    )  # raw counts recovered from cps x time / attenuation


# ---- the traps --------------------------------------------------------------------------------


def test_direct_beam_is_found_and_masked(tmp_path: Path) -> None:
    ds = build(tmp_path)
    cur, det = extract_reflectivity(ds, opts())
    cur_raw, det_raw = extract_reflectivity(ds, opts(direct_beam=False))
    assert det["direct_beam"] is not None and det_raw["direct_beam"] is None
    v, v_raw = np.asarray(cur.values), np.asarray(cur_raw.values)
    near, near_raw = v[:, 3] < 0.12, v_raw[:, 3] < 0.12
    # the spike sits in a background window of the first angles: unmasked it drives the net negative
    assert (v_raw[near_raw, 0] < 0).any()
    assert (v[near, 0] > 0).all()
    assert {c["id"]: c for c in det["checks"]["checks"]}["direct_beam"]["value"] is not None


def test_dead_and_hot_channels_are_left_out_and_reported(tmp_path: Path) -> None:
    cur, det = extract_reflectivity(build(tmp_path, dead=(60,), hot=(90, 126)), opts())
    ch = next(c for c in det["checks"]["checks"] if c["id"] == "channels")
    kinds = {(c["channel"], c["kind"]) for c in ch["value"]["channels"]}
    assert {(91, "hot"), (127, "hot")} <= kinds
    z = zscores(cur, det)
    assert abs(float(np.mean(z))) < 0.3 and float(np.std(z)) < 1.6


def test_two_dead_channels_in_the_ridge_are_both_found_and_fail(tmp_path: Path) -> None:
    _, det = extract_reflectivity(build(tmp_path, dead=(128, 131)), opts())
    ch = next(c for c in det["checks"]["checks"] if c["id"] == "channels")
    assert {(c["channel"], c["kind"]) for c in ch["value"]["channels"]} == {
        (129, "dead"),
        (132, "dead"),
    }
    assert ch["status"] == "fail" and not det["checks"]["usable"]


def test_uneven_channel_spacing(tmp_path: Path) -> None:
    ds = build(tmp_path, uneven=0.3)
    cur, det = extract_reflectivity(ds, opts())
    z = zscores(cur, det)
    assert abs(float(np.mean(z))) < 0.3 and float(np.std(z)) < 1.35


def test_asymmetric_ridge_with_tail_and_drifting_background(tmp_path: Path) -> None:
    ds = build(tmp_path, beam="asym", drift=0.6, slope=0.4)
    cur, det = extract_reflectivity(ds, opts())
    assert abs(det["ridge"]["theta_offset_deg"] - T.theta_offset) < 0.001
    assert abs(float(np.mean(zscores(cur, det)))) < 0.5


@pytest.mark.parametrize(
    "kw", [{"layout": "mesh"}, {"layout": "coupled"}, {"schema": 1, "attenuate": False}]
)
def test_other_layouts_and_schemas(tmp_path: Path, kw: dict[str, Any]) -> None:
    ds = build(
        tmp_path,
        **({"omega": np.arange(0.05, 3.0, 0.02)} if kw.get("layout") == "coupled" else {}),
        **kw,
    )
    cur, det = extract_reflectivity(ds, opts())
    assert det["n_points"] > 100
    assert abs(det["ridge"]["theta_offset_deg"] - T.theta_offset) < 0.001
    # coupled strips are a few channels wide per angle: judge them from 1 deg, where they are smooth
    z = zscores(cur, det, 1.0 if kw.get("layout") == "coupled" else 0.6)
    assert (
        abs(float(np.mean(z))) < 0.35 and float(np.std(z)) < 1.6
    )  # coupled: a few channels per angle, a little looser


def test_dead_time_is_corrected_only_when_given(tmp_path: Path) -> None:
    ds = build(tmp_path, dead_time=8e-6)
    plain, det = extract_reflectivity(ds, opts())
    fixed, det2 = extract_reflectivity(ds, opts(dead_time=8e-6))
    a, b = np.asarray(plain.values)[:, 0], np.asarray(fixed.values)[:, 0]
    inc = [x for x in det["angles"] if x["included"]]
    top = int(np.argmax([x["max_rate"] for x in inc]))
    assert 1.02 < b[top] / a[top] < 1.6
    assert any("dead_time_large" in x["flags"] for x in det2["angles"] if x["included"])
    _, det3 = extract_reflectivity(ds, opts(dead_time=1e-3))
    assert any(x["reason"] and "too high" in x["reason"] for x in det3["angles"])


def test_bent_sample_is_flagged_and_followed(tmp_path: Path) -> None:
    ds = build(tmp_path, bend=0.012, widen=0.6)
    cur, det = extract_reflectivity(ds, opts())
    by = {c["id"]: c for c in det["checks"]["checks"]}
    assert by["offset_constant"]["status"] == "fail" and det["checks"]["verdict"] == "fail"
    assert by["width_constant"]["status"] != "ok"
    cur2, det2 = extract_reflectivity(ds, opts(follow_trend=True))
    by2 = {c["id"]: c for c in det2["checks"]["checks"]}
    assert by2["offset_constant"]["status"] != "fail"
    assert det2["n_points"] >= det["n_points"] - 5


def test_band_too_narrow_is_visible(base_map: DataStruct) -> None:
    _, det = extract_reflectivity(base_map, opts(band_half_width=0.012))
    by = {c["id"]: c for c in det["checks"]["checks"]}
    assert by["band_wide_enough"]["status"] in ("warn", "fail")


def test_clean_map_passes_its_checks(base_result: tuple[DataStruct, dict[str, Any]]) -> None:
    ch = base_result[1]["checks"]
    assert ch["verdict"] == "ok" and ch["usable"]
    assert {c["id"] for c in ch["checks"]} >= {
        "ridge_everywhere",
        "offset_constant",
        "width_constant",
        "band_wide_enough",
        "background_sides_agree",
        "count_rate",
        "channels",
        "direct_beam",
        "resolution",
    }


def test_details_carry_what_a_window_draws(base_result: tuple[DataStruct, dict[str, Any]]) -> None:
    angles = [a for a in base_result[1]["angles"] if a["included"]]
    a = angles[len(angles) // 2]
    assert a["band_lo"] < a["two_theta_ridge"] < a["band_hi"]
    assert a["left"][1] < a["band_lo"] and a["right"][0] > a["band_hi"]


def test_ridge_at_the_edge_of_a_strip_is_left_out() -> None:
    from quantized.calc.refl_map_band import cut_strip

    x = 2.0 + np.arange(40) * 0.0131
    rng = np.random.default_rng(0)
    n = rng.poisson(0.5, 40).astype(float)
    s = Strip(
        omega=1.0,
        two_theta=x,
        counts=n,
        atten=np.ones(40),
        time=1.0,
        row=0,
        index=np.arange(40),
        width=np.full(40, 0.0131),
    )
    rec = cut_strip(s, x[1] - 2.0, 0.05, 0.026, 0.1, MapOptions(), None)  # ridge at channel 1
    assert rec["reason"] == "the ridge is at the edge of the strip"


def test_one_sided_background_is_flagged(base_map: DataStruct) -> None:
    ss = read_strips(base_map)
    s = ss.strips[150]
    from quantized.calc.refl_map_band import cut_strip

    off = 0.03
    rec = cut_strip(s, off, 0.05, 0.026, 0.1, MapOptions(), None)
    assert rec["reason"] is None and "one_sided" not in rec["flags"]
    # keep only the channels at and above the band's lower edge: the left window is gone
    keep = s.delta - off > -0.05
    s2 = Strip(
        s.omega,
        s.two_theta[keep],
        s.counts[keep],
        s.atten[keep],
        s.time,
        s.row,
        s.index[keep],
        s.width[keep],
    )
    rec2 = cut_strip(s2, off, 0.05, 0.026, 0.1, MapOptions(), None)
    assert rec2["reason"] is None and "one_sided" in rec2["flags"] and rec2["model"] == "mean"


# ---- refusals ---------------------------------------------------------------------------------


def test_wide_angle_map_is_refused(tmp_path: Path) -> None:
    ds = build(tmp_path, omega=np.arange(10.0, 30.0, 0.5))
    with pytest.raises(ValueError, match="wide-angle"):
        extract_reflectivity(ds)


def test_not_a_map_and_other_map_kinds_are_refused() -> None:
    one = DataStruct.create(
        np.arange(5.0), np.ones((5, 1)), labels=["Intensity"], units=["cps"], metadata={}
    )
    with pytest.raises(ValueError, match="not a 2theta-omega detector map"):
        extract_reflectivity(one)
    pole = DataStruct.create(
        np.arange(6.0),
        np.ones((6, 3)),
        labels=["2Theta", "Omega", "Intensity"],
        units=["deg", "deg", "cps"],
        metadata={"mesh_kind": "pole", "map_shape": [2, 3]},
    )
    with pytest.raises(ValueError, match="pole data set"):
        extract_reflectivity(pole)


def test_normalised_intensities_are_refused(base_map: DataStruct) -> None:
    v = np.array(base_map.values, dtype=float)
    v[:, 2] = v[:, 2] * 1.37
    md = {k: val for k, val in base_map.metadata.items() if k != "attenuation_factors"}
    odd = DataStruct.create(
        np.asarray(base_map.time),
        v,
        labels=list(base_map.labels),
        units=list(base_map.units),
        metadata=md,
    )
    with pytest.raises(ValueError, match="not whole counts"):
        extract_reflectivity(odd)


def test_no_ridge_is_refused(tmp_path: Path) -> None:
    ds = build(tmp_path, ridge=False)
    with pytest.raises(ValueError, match="no specular ridge was found"):
        extract_reflectivity(ds)


def test_missing_wavelength_and_time_are_refused(base_map: DataStruct) -> None:
    md = {**base_map.metadata, "wavelength_a": None}
    ds = DataStruct.create(
        np.asarray(base_map.time),
        np.asarray(base_map.values),
        labels=list(base_map.labels),
        units=list(base_map.units),
        metadata=md,
    )
    with pytest.raises(ValueError, match="wavelength"):
        extract_reflectivity(ds)
    md2 = {**base_map.metadata, "counting_time": float("nan")}
    ds2 = DataStruct.create(
        np.asarray(base_map.time),
        np.asarray(base_map.values),
        labels=list(base_map.labels),
        units=list(base_map.units),
        metadata=md2,
    )
    with pytest.raises(ValueError, match="count time"):
        extract_reflectivity(ds2)


def test_unknown_resolution_is_said_not_invented(base_map: DataStruct) -> None:
    cur, det = extract_reflectivity(base_map, opts(resolution="none"))
    assert np.isnan(np.asarray(cur.values)[:, 2]).all()
    assert any("resolution is unknown" in w for w in det["warnings"])


# ---- the fit ----------------------------------------------------------------------------------


def test_fit_recovers_the_film_and_the_offset() -> None:
    runs = [run_seed(s, with_naive=False) for s in range(8)]
    for name, truth in (
        ("L1.thickness", T.thickness),
        ("L1.sld", T.sld),
        ("L1.roughness", T.roughness),
        ("theta_offset", T.theta_offset),
    ):
        v = np.array([r["strip"]["values"][name][0] for r in runs])
        e = np.array([r["strip"]["values"][name][1] for r in runs], dtype=float)
        tol = {"L1.thickness": 0.005, "L1.sld": 0.02, "L1.roughness": 0.05, "theta_offset": 0.15}[
            name
        ]
        assert abs(float(np.mean(v)) / truth - 1.0) < tol, name
        pull = (v - truth) / e
        assert float(np.std(pull)) < 2.0, name  # the stated errors are about the scatter
    assert float(np.median([r["strip"]["chi2r"] for r in runs])) < 1.6
    assert all(r["verdict"] == "ok" for r in runs)


def test_route_returns_curve_and_details(base_map: DataStruct) -> None:
    body = {"dataset": base_map.to_dict(), "options": {"incidentRate": T.i0, "followTrend": True}}
    res = TestClient(create_app()).post("/api/refl-map/extract", json=body)
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["curve"]["labels"][:3] == ["R", "dR", "dQ"]
    assert out["details"]["checks"]["verdict"] in ("ok", "check", "fail")
    assert out["details"]["ridge"]["offset_err_deg"] > 0


def test_route_refuses_a_wide_angle_map_in_plain_words(tmp_path: Path) -> None:
    ds = build(tmp_path, omega=np.arange(20.0, 22.0, 0.1), direct_beam=False)
    res = TestClient(create_app()).post("/api/refl-map/extract", json={"dataset": ds.to_dict()})
    assert res.status_code == 422
    assert "wide-angle" in res.json()["detail"]


def test_route_rejects_an_unknown_option(base_map: DataStruct) -> None:
    body = {"dataset": base_map.to_dict(), "options": {"deadtime": 1e-6}}
    assert TestClient(create_app()).post("/api/refl-map/extract", json=body).status_code == 422


def test_a_given_ridge_offset_is_used_and_the_estimate_reported(base_map: DataStruct) -> None:
    _, det = extract_reflectivity(base_map, opts(ridge_offset=0.02, follow_trend=True))
    assert det["ridge"]["offset_deg"] == 0.02
    assert any(w.startswith("Estimated from the map") for w in det["warnings"])


def test_coupled_maps_say_their_errors_are_weaker(tmp_path: Path) -> None:
    _, det = extract_reflectivity(build(tmp_path, layout="coupled"), opts())
    check = next(c for c in det["checks"]["checks"] if c["id"] == "layout")
    assert check["status"] == "warn" and det["checks"]["verdict"] != "ok"


def test_dead_channels_in_the_ridge_refuse_and_say_why(tmp_path: Path) -> None:
    ds = build(tmp_path, seed=2, beam="asym", uneven=0.3, dead=(128, 131), hot=(90, 126))
    with pytest.raises(ValueError, match="too much of the ridge has no data .dead or hot channels"):
        extract_reflectivity(ds, opts())


def test_a_dead_channel_inside_the_ridge_fails_the_check(tmp_path: Path) -> None:
    _, det = extract_reflectivity(build(tmp_path, dead=(131,)), opts())
    check = next(c for c in det["checks"]["checks"] if c["id"] == "channels")
    assert check["status"] == "fail" and check["value"]["missing_share"] > 0.05
    assert not det["checks"]["usable"]



def test_the_incident_rate_error_is_not_in_dr(base_map: DataStruct) -> None:
    a, _ = extract_reflectivity(base_map, opts())
    b, det = extract_reflectivity(base_map, opts(incident_rate_err=0.05 * T.i0))
    assert np.allclose(np.asarray(a.values)[:, 1], np.asarray(b.values)[:, 1])
    assert det["scale_rel_err"] == pytest.approx(0.05)
    assert b.metadata["scale_rel_err"] == pytest.approx(0.05)


# ---- the window's needs -----------------------------------------------------------------------


def test_curve_declares_its_error_columns(base_result: tuple[DataStruct, dict[str, Any]]) -> None:
    roles = base_result[0].metadata["error_roles"]
    assert [(r["channel"], r["target"], r["axis"]) for r in roles] == [(1, 0, "y"), (2, -1, "x")]


def test_quick_skips_only_the_checks(
    base_map: DataStruct, base_result: tuple[DataStruct, dict[str, Any]]
) -> None:
    curve, det = extract_reflectivity(base_map, opts(), checks=False)
    assert det["checks"] is None
    np.testing.assert_array_equal(curve.values, base_result[0].values)


def test_each_angle_reports_the_band_centre(
    base_result: tuple[DataStruct, dict[str, Any]],
) -> None:
    det = base_result[1]
    centres = [a["centre"] for a in det["angles"] if a["included"]]
    np.testing.assert_allclose(centres, det["ridge"]["offset_deg"], atol=1e-9)


def test_route_takes_the_import_handle(tmp_path: Path) -> None:
    client = TestClient(create_app())
    simulate(tmp_path / "m.xrdml", 1, T)
    with (tmp_path / "m.xrdml").open("rb") as f:
        up = client.post("/api/parsers/upload", files={"file": ("m.xrdml", f)})
    handle = up.headers["X-Dataset-Handle"]
    body = {"dataset_handle": handle, "options": {}, "quick": True}
    res = client.post("/api/refl-map/extract", json=body)
    assert res.status_code == 200, res.text
    assert res.json()["details"]["checks"] is None
    gone = client.post("/api/refl-map/extract", json={**body, "dataset_handle": "nope"})
    assert gone.status_code == 409

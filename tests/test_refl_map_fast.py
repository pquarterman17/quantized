"""The all-angles band cut against the one-angle definition, and the preparation cache."""

from __future__ import annotations

from dataclasses import fields, replace
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _refl_map_sim import Truth, simulate
from quantized.app import create_app
from quantized.calc import refl_map_extract
from quantized.calc.refl_map_band import MapOptions, cut_strip
from quantized.calc.refl_map_bands import cut_strips
from quantized.calc.refl_map_extract import extract_reflectivity
from quantized.calc.refl_map_prepare import PREPARE_FIELDS, prepare_key, prepare_map
from quantized.datastruct import DataStruct
from quantized.io.xrdml import import_xrdml
from quantized.routes import _reflmapcache

T = Truth()


def build(tmp: Path, **kw: Any) -> DataStruct:
    simulate(tmp / "m.xrdml", 1, T, **kw)
    return import_xrdml(tmp / "m.xrdml")


def same(a: Any, b: Any, where: str) -> None:
    if isinstance(a, float):
        assert a == pytest.approx(b, rel=1e-7, abs=1e-9, nan_ok=True), where
    elif isinstance(a, list):
        assert len(a) == len(b), where
        for x, y in zip(a, b, strict=True):
            same(x, y, where)
    else:
        assert a == b, where


MAPS: dict[str, dict[str, Any]] = {
    "mesh": {},
    "dead_hot": {"dead": (52,), "hot": (70,)},
    "coupled": {"layout": "coupled"},
}
OPTIONS = [
    {},
    {"background": "mean"},
    {"dead_time": 2e-6},
    {"band_half_width": 0.15, "gap": 0.0, "window": 0.5},
    {"band_half_width": 0.02, "window": 0.06},
    {"direct_beam": False, "follow_trend": True},
]


@pytest.mark.parametrize("name", list(MAPS))
def test_all_angles_at_once_matches_one_at_a_time(tmp_path: Path, name: str) -> None:
    ds = build(tmp_path, **MAPS[name])
    for over in OPTIONS:
        opt = MapOptions(**over)
        p = prepare_map(ds, opt)
        half = opt.band_half_width or p.ridge.half_width
        gap = 0.026 if opt.gap is None else opt.gap
        win = opt.window or 2 * half
        prof = (p.ridge.profile_x, p.ridge.profile_p)
        strips = p.strips.strips
        offs = [p.ridge.offset] * len(strips)
        fast = cut_strips(strips, offs, half, gap, win, opt, p.direct, prof)
        for s, off, got in zip(strips, offs, fast, strict=True):
            want = cut_strip(s, off, half, gap, win, opt, p.direct, prof)
            assert list(got) == list(want), (over, s.omega)
            for key in want:
                same(got[key], want[key], f"{name} {over} omega={s.omega:.3f} {key}")


def test_extract_with_a_kept_preparation_gives_the_same_curve(tmp_path: Path) -> None:
    ds = build(tmp_path)
    kept = prepare_map(ds, MapOptions())
    for half in (None, 0.09, 0.04):
        opt = MapOptions(band_half_width=half)
        a, da = extract_reflectivity(ds, opt)
        b, db = extract_reflectivity(ds, opt, prepared=kept)
        np.testing.assert_array_equal(a.values, b.values)
        assert da["warnings"] == db["warnings"]


def test_the_key_holds_every_option_the_preparation_reads(tmp_path: Path) -> None:
    ds = build(tmp_path)
    base = prepare_map(ds, MapOptions())
    changes: dict[str, Any] = {
        "wavelength": 1.0, "background": "mean", "band_half_width": 0.1, "gap": 0.05,
        "window": 0.2, "ridge_offset": 0.05, "max_offset": 0.2, "theta_offset": 0.01,
        "use_estimated_offset": True, "dead_time": 1e-6, "incident_rate": 1e6,
        "incident_rate_err": 10.0, "footprint": True, "beam_width": 0.1, "sample_length": 10.0,
        "profile": "gaussian", "resolution": "none", "divergence_sigma": 0.01,
        "direct_beam": False, "follow_trend": True,
    }  # fmt: skip
    assert set(changes) == {f.name for f in fields(MapOptions)}, "a new option: add it here"
    for name, value in changes.items():
        opt = replace(MapOptions(), **{name: value})
        if name in PREPARE_FIELDS:
            assert prepare_key(opt) != prepare_key(MapOptions()), name
            continue
        other = prepare_map(ds, opt)
        assert other.ridge.offset == base.ridge.offset and other.direct == base.direct, name
        np.testing.assert_array_equal(
            other.strips.strips[3].counts, base.strips.strips[3].counts, err_msg=name
        )


def test_cache_is_bounded_and_keyed_by_map_and_options(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ds = build(tmp_path)
    made: list[tuple[object, ...]] = []
    real = prepare_map

    def spy(d: DataStruct, o: MapOptions) -> Any:
        made.append(prepare_key(o))
        return real(d, o)

    monkeypatch.setattr(_reflmapcache, "prepare_map", spy)
    _reflmapcache.clear()
    _reflmapcache.cached_prepare("a", ds, MapOptions())
    _reflmapcache.cached_prepare("a", ds, MapOptions(band_half_width=0.1))
    assert len(made) == 1
    _reflmapcache.cached_prepare("a", ds, MapOptions(ridge_offset=0.02))
    _reflmapcache.cached_prepare("b", ds, MapOptions())
    assert len(made) == 3
    for handle in ("c", "d", "e"):
        _reflmapcache.cached_prepare(handle, ds, MapOptions())
    _reflmapcache.cached_prepare("a", ds, MapOptions())
    assert len(made) == 7  # "a" was pushed out
    _reflmapcache.cached_prepare(None, ds, MapOptions())
    _reflmapcache.cached_prepare(None, ds, MapOptions())
    assert len(made) == 9
    _reflmapcache.clear()


def test_extract_uses_the_all_angles_cut() -> None:
    assert refl_map_extract.cut_strips is cut_strips

# ---- what the window needs --------------------------------------------------------------------


def test_the_curve_declares_its_error_columns_and_each_angle_its_centre(tmp_path: Path) -> None:
    curve, det = extract_reflectivity(build(tmp_path))
    roles = curve.metadata["error_roles"]
    assert [(r["channel"], r["target"], r["axis"]) for r in roles] == [(1, 0, "y"), (2, -1, "x")]
    centres = [a["centre"] for a in det["angles"] if a["included"]]
    np.testing.assert_allclose(centres, det["ridge"]["offset_deg"], atol=1e-9)


def test_quick_skips_only_the_checks(tmp_path: Path) -> None:
    ds = build(tmp_path)
    full, _ = extract_reflectivity(ds)
    curve, det = extract_reflectivity(ds, checks=False)
    assert det["checks"] is None
    np.testing.assert_array_equal(curve.values, full.values)


def test_route_takes_the_import_handle(tmp_path: Path) -> None:
    client = TestClient(create_app())
    simulate(tmp_path / "m.xrdml", 1, T)
    with (tmp_path / "m.xrdml").open("rb") as f:
        up = client.post("/api/parsers/upload", files={"file": ("m.xrdml", f)})
    handle = up.headers["X-Dataset-Handle"]
    body = {"dataset_handle": handle, "options": {}, "quick": True}
    res = client.post("/api/refl-map/extract", json=body)
    assert res.status_code == 200, res.text
    assert res.headers["X-Dataset-Handle"] == handle
    assert res.json()["details"]["checks"] is None
    gone = client.post("/api/refl-map/extract", json={**body, "dataset_handle": "nope"})
    assert gone.status_code == 409


def test_a_curve_in_counts_states_the_level_its_fit_starts_from(tmp_path: Path) -> None:
    ds = build(tmp_path)
    foot = {"footprint": True, "beam_width": T.beam_width, "sample_length": T.sample_length}
    counts, _ = extract_reflectivity(ds, MapOptions(**foot, use_estimated_offset=True))
    assert counts.metadata["intensity"] == pytest.approx(T.i0, rel=0.1)  # a start, not a fit
    assert counts.metadata["intensity_estimate"] is True
    scaled, _ = extract_reflectivity(ds, MapOptions(**foot, incident_rate=T.i0))
    assert "intensity" not in scaled.metadata

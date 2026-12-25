"""DREAM bands for the nuclear, magnetic and angle profiles of a tilted fit
(``calc.refl_dream_magnetic``): an additive ``magnetic_bands`` field of the result."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_dream_magnetic import MagneticBands, _fold, _one_turn, angle_table_notes
from quantized.heavy_import import heavy_imports
from test_refl_flip_domains import _START, _data, _domains, _first

pytest.importorskip("bumps")
KEYS = {"lo95", "lo68", "median", "hi68", "hi95"}
_P = (2.5, 16.0, 50.0, 84.0, 97.5)


def _run(params: list[dict], truth: list[dict]) -> dict:
    return sample_reflectivity(params, _data(truth, 11), samples=1500, burn=20, pop=4,
                               band_draws=30, seed=1)


def test_two_domains_get_bands_for_each_stack() -> None:
    truth = _domains(False, b=(70.0, False), share=(0.4, 0.0, 1.0))
    out = _run(_domains(True, b=(60.0, True), share=(0.35, 0.0, 1.0), start=_START), truth)
    bands = out["magnetic_bands"]
    assert [b["stack"] for b in bands] == ["stack 1", "stack 2"]
    for b in bands:
        assert len(b["z"]) == len(b["nuclear"]["median"]) == len(b["angle"]["median"])
        for field in ("nuclear", "magnetic", "angle"):
            assert set(b[field]) == KEYS
        lo = np.array(b["nuclear"]["lo95"])
        hi = np.array(b["nuclear"]["hi95"])
        assert (lo <= hi + 1e-18).all()
    film = [i for i, z in enumerate(bands[1]["z"]) if 50 < z < 250]
    ang1 = [bands[0]["angle"]["median"][i] for i in film]
    ang2 = [bands[1]["angle"]["median"][i] for i in film]
    assert all(a == 0.0 for a in ang1) and all(20 < a < 150 for a in ang2)
    assert bands[1]["angle"]["median"][0] is None  # the incident medium is not magnetic
    assert "magnetic_bands" in out and out["sld_bands"]


def test_a_run_says_which_domain_values_the_data_cannot_fix() -> None:
    truth = _domains(False, a=(20.0, False), b=(80.0, False), share=(0.4, 0.0, 1.0))
    out = _run(_domains(True, a=(25.0, True), b=(70.0, True), share=(0.35, 0.0, 1.0),
                        start=_START), truth)
    assert any("cannot all be fitted" in w for w in out["warnings"])


def test_a_collinear_model_has_no_magnetic_bands() -> None:
    p = [{"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 300.0, "vary": True,
                                            "min": 250, "max": 350},
         {"name": "L1.sld", "value": 4e-6}, {"name": "L1.roughness", "value": 4.0},
         {"name": "L2.sld", "value": 2.07e-6}, {"name": "L1.msld", "value": 1e-6}]
    q = np.geomspace(0.01, 0.2, 40)
    from quantized.calc.refl_fit import model_curves
    r = model_curves(p, q.tolist(), ["+", "-"])
    ch = [{"q": q.tolist(), "r": c.tolist(), "dr": (0.05 * c + 1e-7).tolist(), "spin": s}
          for c, s in zip(r, ["+", "-"], strict=True)]
    out = sample_reflectivity(p, ch, samples=300, burn=10, pop=4, band_draws=10, seed=1)
    assert "magnetic_bands" not in out


def test_the_angle_band_shows_one_sign_of_the_mirror_pair() -> None:
    """A posterior that visits +angle and -angle would average to zero; each draw is shown
    with its first tilted layer positive (the data cannot tell the sign)."""
    a = np.array([np.nan, -40.0, 0.0, -120.0, np.nan])
    np.testing.assert_array_equal(_fold(a)[1:4], [40.0, 0.0, 120.0])
    np.testing.assert_array_equal(_fold(np.array([np.nan, 30.0, 0.0])), [np.nan, 30.0, 0.0])
    np.testing.assert_array_equal(_fold(np.array([0.0, 180.0, 0.0])), [0.0, 180.0, 0.0])


def test_the_angle_band_of_a_near_antiparallel_layer_does_not_straddle_the_cut() -> None:
    bands = MagneticBands()
    z = [0.0, 1.0]
    # The first tilted layer (nearest the ambient, the far end) fixes the sign at +90.
    bands._draws[("S1", 0)] = [
        {"z": z, "nuclear": [0.0, 0.0], "magnetic": [1.0, 1.0], "angle": [a, 90.0]}
        for a in (178.0, -178.0, 179.0, -179.0, -177.0)
    ]
    bands._names[("S1", 0)] = None
    angle = bands.result()[0]["angle"]
    # Unwrapped by hand: 178, 182, 179, 181, 183 -> median 181, all within 178..183.
    assert angle["median"][0] == pytest.approx(181.0)
    assert 178.0 <= angle["lo95"][0] <= angle["hi95"][0] <= 183.0
    assert angle["median"][1] == pytest.approx(90.0)


@pytest.mark.parametrize("centre", [-100.0, -60.0, 0.0, 30.0])
def test_a_stray_draw_does_not_move_a_band_away_from_the_cut(centre: float) -> None:
    """The stray draw itself may move by a whole turn; the percentiles of 102 draws hardly do."""
    far = centre + 200.0 if centre < -20.0 else centre - 181.0
    draws = np.r_[np.linspace(centre - 5, centre + 5, 101), far][:, None]
    np.testing.assert_allclose(np.percentile(_one_turn(draws), _P, axis=0),
                               np.percentile(draws, _P, axis=0), atol=0.3)


def _wrap(a: np.ndarray) -> np.ndarray:
    return np.asarray(180.0 - (180.0 - a) % 360.0)


@pytest.mark.parametrize(("centre", "seed"),
                         [(130.0, 0), (120.0, 0), *[(135.0, s) for s in range(8)]])
def test_a_wide_cluster_short_of_antiparallel_gets_the_band_of_the_unwrapped_draws(
    centre: float, seed: int
) -> None:
    """The reference is the sample before it is wrapped into (-180, 180]: no unwrapping."""
    raw = np.random.default_rng(seed).normal(centre, 30.0, 4000)
    got = np.percentile(_one_turn(_wrap(raw)[:, None])[:, 0], _P)
    np.testing.assert_allclose(got, np.percentile(raw, _P), atol=0.5)


def test_a_cluster_just_below_the_cut_keeps_its_sign() -> None:
    draws = np.array([-177.0, -174.0, -178.0, 179.0, -176.0])[:, None]
    np.testing.assert_array_equal(_one_turn(draws)[:, 0], [-177.0, -174.0, -178.0, -181.0, -176.0])


@pytest.mark.parametrize(("mode", "one_cluster"), [(100.0, False), (150.0, True)])
def test_two_modes_either_side_of_the_field(mode: float, one_cluster: bool) -> None:
    """Modes far enough round count as one cluster about 180; nearer ones stay where they are."""
    draws = np.r_[np.random.default_rng(1).normal(mode, 3.0, 2000),
                  np.random.default_rng(2).normal(-mode, 3.0, 2000)][:, None]
    got = np.percentile(_one_turn(draws), (2.5, 97.5))
    want = (mode - 5.0, 360.0 - mode + 5.0) if one_cluster else (-mode - 5.0, mode + 5.0)
    np.testing.assert_allclose(got, want, atol=1.0)


# A layer 1 degree either side of antiparallel, as a table bounded -180..180 and 0..360 holds it.
_ENDS = np.tile([179.0, -179.0], 100)
_TURNED = np.tile([179.0, 181.0], 100)


def _wrap_notes(warnings: list[str]) -> list[str]:
    return [w for w in warnings if "wrap past +-180" in w]


@pytest.mark.parametrize("name", ["L1.mangle", "mix.moment_angle"])
def test_draws_at_both_ends_of_the_range_are_reported_with_the_bounds_to_use(name: str) -> None:
    (note,) = angle_table_notes(["L1.thickness", name], np.c_[_ENDS, _ENDS])
    assert "wrap past +-180" in note and "0 to 360" in note
    assert note.endswith("for: " + name)  # the thickness column is not an angle
    assert angle_table_notes([name], _TURNED[:, None]) == []


def test_a_stuck_chain_opposite_the_cluster_does_not_hide_the_wrap() -> None:
    """One chain of ten left along the field: turned about 180 its draws go to both 0 and 360."""
    draws = np.r_[np.tile(_ENDS, 9)[:900], np.tile([0.1, -0.1], 50)][:, None]
    assert _wrap_notes(angle_table_notes(["L1.mangle"], draws))


@pytest.mark.parametrize(("bounds", "angles", "warned"),
                         [((-180.0, 180.0), _ENDS, True), ((0.0, 360.0), _TURNED, False)])
def test_the_parameter_table_says_when_an_angle_wraps_its_bounds(
    bounds: tuple[float, float], angles: np.ndarray, warned: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``sample_reflectivity`` hands its angle draws, in degrees, to that rule. Where DREAM's
    chains end up depends on the seed and the platform's arithmetic, so the run is real but the
    angle column of the chains it returns is replaced (bumps holds them bound-normalised)."""
    with heavy_imports("bumps.dream.core"):  # as production does: numba kept out of bumps
        from bumps.dream.core import Dream

    real = Dream.sample

    def sample(self: Dream, *args: object, **kwargs: object) -> object:
        state = real(self, *args, **kwargs)
        cum, points, logp = state.chains()
        points = np.array(points)
        k = self.model.labels.index("L1.mangle")
        x = (angles - bounds[0]) / (bounds[1] - bounds[0])
        points[..., k] = np.resize(x, points.shape[:2])
        state.chains = lambda: (cum, points, logp)
        return state

    monkeypatch.setattr(Dream, "sample", sample)
    p = _first(False)
    next(x for x in p if x["name"] == "L1.thickness").update(vary=True)
    next(x for x in p if x["name"] == "L1.mangle").update(
        value=150.0, vary=True, min=bounds[0], max=bounds[1])
    out = sample_reflectivity(p, _data(_first(False), 3), samples=100, burn=0, pop=1,
                              band_draws=2, seed=1)
    row = next(x for x in out["parameters"] if x["name"] == "L1.mangle")
    notes = _wrap_notes(out["warnings"])
    if warned:
        assert len(notes) == 1 and notes[0].endswith("for: L1.mangle")
        assert row["interval95"] == pytest.approx([-179.0, 179.0])  # the unreadable row
    else:
        assert notes == []
        assert row["median"] == pytest.approx(180.0)


def test_a_stray_or_one_sided_angle_is_not_reported_as_wrapping() -> None:
    stray = np.r_[np.linspace(25.0, 35.0, 101), -151.0]
    one_sided = np.r_[np.linspace(-179.5, -178.5, 101), 180.0]
    assert angle_table_notes(["L1.mangle", "L2.mangle"], np.c_[stray, one_sided]) == []

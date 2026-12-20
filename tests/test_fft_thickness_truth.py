"""Film thickness from fringe flanks against two truth models (tests/fft_thickness_models).

Before the flank method, a window holding the film and the substrate peak gave the spacing of the
two peaks (6.9 nm for a 93 nm film, 21.5 nm for a 40 nm film on a 60 times stronger substrate) and
flat noise gave 169 nm. Here: clean fringes are found within 3 %, no film gives no number, and the
coherent and incoherent substrate, the spread in thickness and the counts do not change that.
"""

from __future__ import annotations

import numpy as np
import pytest

from fft_thickness_models import LAM, scan
from quantized.calc.reductions import fft_thickness

LSMO = (3.87, 3.905, 44.0, 49.0)
GAN = (2.593, 2.63, 33.0, 36.0)
YIG = (2.06, 2.00, 40.0, 50.5)


def _thickness(tt: np.ndarray, y: np.ndarray) -> float:
    return float(fft_thickness(tt, y, LAM, max_thickness_nm=400.0)["thickness_nm"])


@pytest.mark.parametrize(
    ("film", "t", "kw"),
    [
        (LSMO, 40.0, dict(s=60.0)),
        (LSMO, 90.0, dict(s=60.0, peak=2e5)),
        (LSMO, 90.0, dict(s=1.0, coherent=True, peak=1e6)),
        (LSMO, 150.0, dict(s=1.0, step=0.005, peak=1e6)),
        (GAN, 90.0, dict(s=1.0, peak=1e6)),
        (GAN, 200.0, dict(s=10.0, step=0.005, peak=1e6)),
        (YIG, 40.0, dict(s=1.0, peak=1e6)),
        (YIG, 92.7, dict(s=10.0, coherent=True, peak=1e5)),
        (YIG, 206.0, dict(s=1.0, step=0.005, peak=1e6)),
        (LSMO, 40.0, dict(s=10.0, model="B", peak=1e5)),
        (YIG, 90.0, dict(s=60.0, model="B", coherent=True, peak=1e6)),
    ],
)
def test_clean_fringes_give_the_thickness(film: tuple, t: float, kw: dict) -> None:
    c, cs, lo, hi = film
    kw = {"step": 0.01, **kw}
    tt, y, true = scan(t, c, cs, lo, hi, **kw)
    assert _thickness(tt, y) == pytest.approx(true, rel=0.03)


def test_substrate_much_stronger_than_the_film_is_not_read_as_a_thickness() -> None:
    """The reported fault: 2*pi over the film-substrate distance (0.0291 1/A) is 21.5 nm."""
    c, cs, lo, hi = LSMO
    for seed in range(4):
        tt, y, true = scan(40.0, c, cs, lo, hi, s=60.0, peak=2e5, seed=seed)
        got = _thickness(tt, y)
        assert got == pytest.approx(true, rel=0.03) and abs(got - 21.5) > 5.0


@pytest.mark.parametrize("model", ["A", "B"])
@pytest.mark.parametrize("window", [LSMO, GAN, YIG])
def test_no_film_gives_no_number(model: str, window: tuple) -> None:
    c, cs, lo, hi = window
    for seed in range(3):
        tt, y, _ = scan(0.0, c, cs, lo, hi, s=10.0, peak=1e5, model=model, seed=seed)
        with pytest.raises(ValueError, match="no fringes found|no certain thickness"):
            _thickness(tt, y)


def test_flat_noise_gives_no_number() -> None:
    rng = np.random.default_rng(0)
    tt = np.arange(40.0, 50.5, 0.01)
    with pytest.raises(ValueError, match="no fringes found|no certain thickness"):
        _thickness(tt, rng.poisson(50.0, tt.size).astype(float))


def test_the_flanks_are_reported() -> None:
    c, cs, lo, hi = YIG
    tt, y, true = scan(90.0, c, cs, lo, hi, s=10.0, peak=1e6)
    r = fft_thickness(tt, y, LAM, max_thickness_nm=400.0)
    assert {"low", "high"} <= {f["side"] for f in r["flanks"]}
    assert all(f["periods"] >= 4 for f in r["flanks"] if f["ok"])
    assert sum(f["ok"] for f in r["flanks"]) >= 2
    assert r["uncertainty_nm"] < 0.03 * true
    assert len(r["bragg_peaks_q"]) >= 1


def test_a_range_with_too_few_fringes_is_refused() -> None:
    c, cs, lo, hi = YIG
    tt, y, _ = scan(3.0, c, cs, 38.0, 50.0, s=1.0, peak=1e5)
    with pytest.raises(ValueError, match="no fringes found|no certain thickness"):
        _thickness(tt, y)


@pytest.mark.parametrize(
    ("n_rep", "fb", "s", "coherent"),
    [(20, 0.3, 0.0, False), (26, 0.6, 10.0, False), (10, 0.3, 10.0, True)],
)
def test_superlattice_gives_the_thickness_of_the_whole_stack(
    n_rep: int, fb: float, s: float, coherent: bool
) -> None:
    from fft_thickness_models import superlattice

    tt, y, total, period = superlattice(
        n_rep, 8, 7, 3.87, 3.95, fb, 43.0, 50.0, s=s, coherent=coherent
    )
    r = fft_thickness(tt, y, LAM, max_thickness_nm=400.0)
    assert r["thickness_nm"] == pytest.approx(total, rel=0.03)
    if r["superlattice_nm"] is not None:  # satellites recognised: the note says what the number is
        assert r["superlattice_nm"] == pytest.approx(period, rel=0.05)
        assert "whole stack" in r["uncertainty_note"]


def test_refusal_says_what_each_stretch_found_and_what_to_try() -> None:
    rng = np.random.default_rng(0)
    tt = np.arange(40.0, 50.5, 0.01)
    with pytest.raises(ValueError, match="Pick a range that holds") as ei:
        _thickness(tt, rng.poisson(50.0, tt.size).astype(float))
    assert "deg" in str(ei.value)


def test_a_period_it_nearly_passed_is_named_and_not_denied() -> None:
    from quantized.calc.fft_flank_fit import _nm

    assert [_nm(v) for v in (9.31, 93.4, 161.0, 1234.0)] == ["9.3", "93", "160", "1200"]

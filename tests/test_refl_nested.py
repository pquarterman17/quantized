"""The nested sampler against evidences that can be written down."""

from __future__ import annotations

import math

import numpy as np
import pytest
from scipy.special import ndtr

from quantized.calc.refl_nested import nested_sampling


def _gauss(mu: np.ndarray, cov: np.ndarray, peak: float = 0.0):
    prec = np.linalg.inv(cov)
    norm = -0.5 * np.linalg.slogdet(2 * np.pi * cov)[1]

    def ll(x: np.ndarray) -> float:
        d = x - mu
        return float(peak + norm - 0.5 * d @ prec @ d)

    return ll


@pytest.mark.parametrize("ndim", [1, 2, 4, 8])
def test_a_gaussian_well_inside_the_box_has_evidence_one(ndim: int) -> None:
    """A normalised Gaussian of width 0.04 inside the unit box integrates to 1: ln Z = 0."""
    ll = _gauss(np.full(ndim, 0.5), 0.04**2 * np.eye(ndim))
    got = [nested_sampling(ll, ndim, n_live=120, seed=s, repeats=2) for s in range(4)]
    z = np.array([g.log_z for g in got])
    err = np.array([g.log_z_err for g in got])
    assert np.all(np.abs(z) < 4 * err + 0.15), (z, err)
    assert all(g.converged for g in got)
    assert np.abs(z.mean()) < 0.25


def test_a_correlated_gaussian_and_a_truncated_one() -> None:
    cov = np.array([[1.0, 0.95], [0.95, 1.0]]) * 0.03**2
    ll = _gauss(np.array([0.4, 0.6]), cov)
    r = nested_sampling(ll, 2, n_live=150, seed=1, repeats=2)
    assert abs(r.log_z) < 4 * r.log_z_err + 0.15
    # centred on a wall of the box: half of it is inside
    ll1 = _gauss(np.array([0.0]), np.array([[0.05**2]]))
    t = nested_sampling(ll1, 1, n_live=150, seed=2, repeats=2)
    assert abs(t.log_z - math.log(0.5)) < 4 * t.log_z_err + 0.15
    # a Gaussian truncated at one side of its mean: the mass left inside
    ll2 = _gauss(np.array([0.1]), np.array([[0.1**2]]))
    t2 = nested_sampling(ll2, 1, n_live=150, seed=3, repeats=2)
    want = math.log(float(ndtr(0.9 / 0.1) - ndtr(-0.1 / 0.1)))
    assert abs(t2.log_z - want) < 4 * t2.log_z_err + 0.15


def test_the_error_bar_is_honest() -> None:
    """Over many seeds the scatter of ln Z is about the quoted error."""
    ll = _gauss(np.full(3, 0.5), 0.05**2 * np.eye(3))
    z = np.array([nested_sampling(ll, 3, n_live=100, seed=s, repeats=2).log_z for s in range(24)])
    quoted = nested_sampling(ll, 3, n_live=100, seed=99, repeats=2).log_z_err
    assert abs(z.mean()) < 3 * z.std() / math.sqrt(z.size) + 0.1
    assert 0.4 * quoted < z.std() < 2.5 * quoted

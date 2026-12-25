"""More Origin built-in **Peak Functions** (category "Peak Functions").

Pure calc layer, imported for its registration side effects. Names, parameter
order and default bounds follow the Origin installation's function library;
only formulas and parameter names are recorded. Declared with
``fit_models_origin_dsl.define``.

Notes
-----
* Origin's ``Gaussian`` (FWHM form: y0, xc, A, w) shares its name with
  quantized's MATLAB-parity ``Gaussian`` (A, mu, sigma), so it is registered as
  ``Gaussian (Origin)``.
* ``GaussMod`` is evaluated as ``A/t0 * exp(-(x-xc)^2/(2 w^2)) * erfcx(-z/sqrt2)/2``
  with ``z = (x-xc)/w - w/t0``: algebraically identical to the exponentially
  modified Gaussian, but without the exp(+) * erfc(-) overflow far left of xc (right of the peak the
  exp * erfc form is used, where erfcx itself overflows).
  ``Giddings`` uses ``i1e`` for the same reason.
* ``Beta`` and ``Weibull3`` have compact (one-sided) support: outside it the
  peak term is 0 (so the curve is the baseline ``y0``), not NaN. Origin instead
  leaves those points undefined and drops them from the fit (fixtures fit_beta,
  fit_weibull3: n = 15 and 56 of 60). Matching that would need every fit path
  (single, global, robust, bumps, batch, the curve JSON) to mask a declared
  model's non-finite values, which is a cross-cutting change to fitting.py and the
  route start logic; the convention is kept and stated in each description.
* ``SchulzFlory`` takes ``x``, ``xc`` and ``w`` as base-10 logarithms (see ``_schulzflory``);
  its published formula text is the same expression in the linear variables.
* Not ported: CCE (nine parameters, two interacting components), HVL,
  FraserSuzuki (its formula tests ``x < 0`` rather than ``x < xc``),
  ConsGaussian (``w1`` and ``w2`` enter only as ``xc*w2 + w1``, so a single
  peak cannot determine both), PearsonIV and the two-curve GaussianLorentz.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray
from scipy.special import erfc, erfcx, gammaln, i1e

from .fit_guess_invspoly import make_solver
from .fit_models_origin_dsl import define

FloatArray = NDArray[np.float64]
PEAK = "Peak Functions"
E = np.exp
_LN2 = math.log(2.0)
_LN10 = math.log(10.0)
_SQ2PI = math.sqrt(2.0 * math.pi)
_PK = "xc=pkx w=pkw"
_W = {"w": 0.0}

def _side(x: FloatArray, xc: float, w1: float, w2: float) -> FloatArray:
    """The width on x's side of the centre: w1 left of xc, w2 right (and at) xc."""
    return np.asarray(np.where(x < xc, w1, w2), dtype=float)


define("Gaussian (Origin)", PEAK, "y0,xc,A,w",
       lambda x, y0, xc, a, w: y0 + a / (w * math.sqrt(math.pi / (4 * _LN2)))
       * E(-4 * _LN2 * (x - xc) ** 2 / w**2),
       lin="y0,A", kinds=_PK, lb=_W)
define("Composite", PEAK, "y0,xc,w,A",
       lambda x, y0, xc, w, a: y0 + a / (w * math.sqrt(math.pi / 2)) * E(-2 * ((x - xc) / w) ** 2),
       lin="y0,A", kinds=_PK, lb=_W)
define("AsymmetricGaussian", PEAK, "y0,xc,w1,w2,A",
       lambda x, y0, xc, w1, w2, a: y0 + a * E(-0.5 * ((x - xc) / _side(x, xc, w1, w2)) ** 2),
       lin="y0,A", kinds="xc=pkx w1=pkw w2=pkw", lb={"w1": 0.0, "w2": 0.0})
define("Bigaussian", PEAK, "y0,xc,H,w1,w2",
       lambda x, y0, xc, h, w1, w2: y0 + h * E(
           -((x - xc) ** 2) / (2 * _side(x, xc, w1, w2) ** 2)),
       lin="y0,H", kinds="xc=pkx w1=pkw w2=pkw", lb={"w1": 0.0, "w2": 0.0})
define("DoniachSunjic", PEAK, "y0,xc,H,w,a",
       lambda x, y0, xc, h, w, a: y0 + h * np.cos(
           math.pi * a / 2 + (1 - a) * np.arctan((x - xc) / w))
       / (w**2 + (x - xc) ** 2) ** ((1 - a) / 2),
       lin="y0,H", kinds=f"{_PK} a=c3")
define("BWF", PEAK, "y0,xc,H,w,q",
       lambda x, y0, xc, h, w, q: y0 + h * (1 + (x - xc) / (q * w)) ** 2
       / (1 + ((x - xc) / w) ** 2),
       lin="y0,H", kinds=f"{_PK} q=sq")
define("Gaussian_LorenCross", PEAK, "y0,xc,A,w,s",
       lambda x, y0, xc, a, w, s: y0 + a / (1 + s * ((x - xc) / w) ** 2
                                           * E(0.5 * (1 - s) * ((x - xc) / w) ** 2)),
       lin="y0,A", kinds=f"{_PK} s=u")


def _gauss_mod(x, y0, a, xc, w, t0):  # type: ignore[no-untyped-def]
    z = (x - xc) / w - w / t0
    g = E(-((x - xc) ** 2) / (2 * w**2))
    # erfcx overflows far RIGHT (0 * inf = NaN at ~37 w); there erfc is safe
    # and its prefactor exp(z^2/2) g is exp(w^2/(2 t0^2) - (x - xc)/t0).
    with np.errstate(over="ignore", invalid="ignore"):
        tail = E(np.minimum(w**2 / (2 * t0**2) - (x - xc) / t0, 700.0)) * erfc(-z / math.sqrt(2))
        body = np.where(z > 0, tail, g * erfcx(-z / math.sqrt(2)))
    return y0 + a / t0 * body / 2


define("GaussMod", PEAK, "y0,A,xc,w,t0", _gauss_mod, lin="y0,A", kinds="xc=pkx w=pkw t0=pkw",
       lb={"w": 0.0, "t0": 0.0})


def _giddings(x, y0, xc, w, a):  # type: ignore[no-untyped-def]
    z = 2 * np.sqrt(xc * x) / w
    body = (a / w) * np.sqrt(xc / x) * i1e(z) * E(-((np.sqrt(x) - np.sqrt(xc)) ** 2) / w)
    # x = 0 is a removable 0 * inf: I1(z) ~ z / 2 gives the limit A xc / w^2 exp(-xc / w).
    return y0 + np.where(x == 0, a * xc / w**2 * E(-xc / w), body)


define("Giddings", PEAK, "y0,xc,w,A", _giddings, lin="y0,A", kinds=_PK, lb=_W, positive_x=True)


def _logistpk(x, y0, xc, w, a):  # type: ignore[no-untyped-def]
    t = E(-np.abs((x - xc) / w))  # 4 e^-z / (1 + e^-z)^2 is even in z
    return y0 + 4 * a * t / (1 + t) ** 2


define("Logistpk", PEAK, "y0,xc,w,A", _logistpk, lin="y0,A", kinds=_PK, lb=_W)
def _invspoly_den_ok(x, p):  # type: ignore[no-untyped-def]
    """True when 1 + A1 u^2 + A2 u^4 + A3 u^6 keeps one sign over the data (no pole inside).

    The denominator is even in u = 2 (x - xc) / w, so its sign over the data is checked at
    every sample and at the one place between samples it can dip: the stationary points of
    the cubic in v = u^2, clipped to the data's v range.
    """
    xc, w, a1, a2, a3 = p[1], p[2], p[4], p[5], p[6]
    if w == 0:
        return False
    v = (2 * (x - xc) / w) ** 2
    den = 1 + a1 * v + a2 * v**2 + a3 * v**3
    lo, hi = den.min(), den.max()
    disc = 4 * a2 * a2 - 12 * a3 * a1  # d/dv (1 + a1 v + a2 v^2 + a3 v^3) = 0
    if a3 != 0 and disc >= 0:
        vmin, vmax = v.min(), v.max()
        for s in (-1, 1):
            r = (-2 * a2 + s * np.sqrt(disc)) / (6 * a3)
            if vmin <= r <= vmax:
                d = 1 + a1 * r + a2 * r**2 + a3 * r**3
                lo, hi = min(lo, d), max(hi, d)
    return bool(lo > 0 or hi < 0)


def _invspoly_den(
    x: FloatArray, xc: float, w: float, a1: float, a2: float, a3: float
) -> FloatArray:
    u = 2 * (x - xc) / w
    return np.asarray(1 + a1 * u**2 + a2 * u**4 + a3 * u**6, dtype=float)


def _invspoly_columns(x: FloatArray, p: FloatArray) -> tuple[FloatArray, list[FloatArray]]:
    """The start search's design for y0 + A / den: [1, 1/den] over a zero base, one evaluation.

    Equal to evaluating the model with (y0, A) = (0, 0), (1, 0) and (0, 1): the same ``den``
    expression, so the columns are the same floats.
    """
    with np.errstate(all="ignore"):
        g = 1.0 / _invspoly_den(x, p[1], p[2], p[4], p[5], p[6])
    return np.zeros(x.shape), [np.ones(x.shape), g]


define("InvsPoly", PEAK, "y0,xc,w,A,A1,A2,A3",
       lambda x, y0, xc, w, a, a1, a2, a3: y0 + a / _invspoly_den(x, xc, w, a1, a2, a3),
       lin="y0,A", kinds=f"{_PK} A1=c3w A2=c3 A3=c3", lb=_W,
       alt_kinds="xc=x w=w A1=c3w A2=c3 A3=c3",
       start_ok=_invspoly_den_ok, columns=_invspoly_columns, fused=make_solver)


def _beta(x, y0, xc, a, w1, w2, w3):  # type: ignore[no-untyped-def]
    u = (x - xc) / w1
    left = np.maximum(1 + (w2 + w3 - 2) / (w2 - 1) * u, 0.0)
    right = np.maximum(1 - (w2 + w3 - 2) / (w3 - 1) * u, 0.0)
    return y0 + a * left ** (w2 - 1) * right ** (w3 - 1)


_SUPPORT_NOTE = (
    "Outside its support the curve is the baseline y0 and those points stay in the fit; "
    "Origin leaves them undefined and drops them from its fit, so counts and sums of squares "
    "differ from Origin's when data lie outside the support."
)
define("Beta", PEAK, "y0,xc,A,w1,w2,w3", _beta, lin="y0,A", kinds="xc=pkx w1=pkw w2=b23 w3=b23",
       lb={"w1": 0.0, "w2": 1.0, "w3": 1.0}, p0={"w2": 2.0, "w3": 2.0},
       note=_SUPPORT_NOTE, ui_note=_SUPPORT_NOTE)
define("Extreme", PEAK, "y0,xc,w,A",
       lambda x, y0, xc, w, a: y0 + a * E(-E(-(x - xc) / w) - (x - xc) / w + 1),
       lin="y0,A", kinds=_PK, lb=_W)


def _weibull3(x, y0, xc, a, w1, w2):  # type: ignore[no-untyped-def]
    if w2 < 1:  # no mode: c ** (1 / w2) is not real, so the curve is undefined, not flat at y0
        return np.full(x.shape, np.nan)
    c = (w2 - 1) / w2
    s = (x - xc) / w1 + c ** (1 / w2)
    sp = np.maximum(s, 0.0)
    body = a * c ** ((1 - w2) / w2) * sp ** (w2 - 1) * E(-(sp**w2) + c)
    return y0 + np.where(s > 0, body, 0.0)


define("Weibull3", PEAK, "y0,xc,A,w1,w2", _weibull3, lin="y0,A", kinds="xc=pkx w1=pkw w2=b23",
       lb={"w1": 0.0, "w2": 0.0}, p0={"w2": 2.0},
       note=_SUPPORT_NOTE, ui_note=_SUPPORT_NOTE)


def _ecs(x, y0, xc, a, w, a3, a4):  # type: ignore[no-untyped-def]
    # The a4 term is (u^4 - 6u^3 + 3) as Origin documents ECS
    # (docs.originlab.com/origin-help/ecs-fitfunc), NOT the Hermite He4
    # (u^4 - 6u^2 + 3) of the Edgeworth-Cramer series and of GCAS below. Looks
    # like an Origin typo, kept for parity: do not "fix" without an owner call.
    u = (x - xc) / w
    series = (1 + (a3 / 6) * u * (u**2 - 3) + (a4 / 24) * (u**4 - 6 * u**3 + 3)
              + (10 * a3**2 / 720) * (u**6 - 15 * u**4 + 45 * u**2 - 15))
    return y0 + a / (w * _SQ2PI) * (E(-0.5 * u**2) * series)


def _gcas(x, y0, xc, a, w, a3, a4):  # type: ignore[no-untyped-def]
    u = (x - xc) / w
    series = 1 + (a3 / 6) * (u**3 - 3 * u) + (a4 / 24) * (u**4 - 6 * u**2 + 3)
    return y0 + a / (w * _SQ2PI) * E(-(u**2) / 2) * series


define("ECS", PEAK, "y0,xc,A,w,a3,a4", _ecs, lin="y0,A",
       kinds="xc=pkxs w=pkw a3=c3w a4=c3w",
       lb={"A": 0.0, "w": 0.0},
       ui_note="Origin's definition (a4 term u^4 - 6u^3 + 3): the peak area is A(1 + a4/4), not A.")
define("GCAS", PEAK, "y0,xc,A,w,a3,a4", _gcas, lin="y0,A", kinds=f"{_PK} a3=c3 a4=c3", lb=_W)


def _pearson7(x, y0, xc, a, w, m):  # type: ignore[no-untyped-def]
    if m <= 0.5:  # no finite area; below, gammaln would drop the sign of Gamma(m - 1/2)
        return np.full(x.shape, np.nan)
    k = 2 ** (1 / m) - 1
    norm = 2 * np.exp(gammaln(m) - gammaln(m - 0.5)) * np.sqrt(k) / (math.sqrt(math.pi) * w)
    return y0 + a * norm * (1 + 4 * k / w**2 * (x - xc) ** 2) ** (-m)


define("PearsonVII", PEAK, "y0,xc,A,w,m", _pearson7, lin="y0,A", kinds="xc=pkx w=pkw m=pm",
       lb={"A": 0.0, "w": 0.0, "m": 0.5}, ub={"m": 170.0}, p0={"m": 2.0})
def _schulzflory(x, y0, xc, w, a):  # type: ignore[no-untyped-def]
    # Origin's definition text reads y0 + A*exp((xc-x)/w)*(x/xc)^(xc/w), but Origin EVALUATES
    # it with x, xc and w as base-10 logarithms (the polymer-mass axis is log M): the same
    # expression in u = 10^x, uc = 10^xc, W = 10^w. Evidence: fixture fit_schulzflory, where
    # the model below reproduces Origin's fitted curve (1000 points) to 9e-16 and its residual
    # sum of squares to 1e-15; the text formula gives 2.3 against Origin's 0.0748 and no
    # permutation of the parameters helps. The (x/xc)^(xc/w) factor is folded into the
    # exponent so that a large x cannot overflow it.
    u, uc, ww = 10.0**x, 10.0**xc, 10.0**w
    return y0 + a * E((uc - u) / ww + (uc / ww) * _LN10 * (x - xc))


define("SchulzFlory", PEAK, "y0,xc,w,A", _schulzflory, lin="y0,A", kinds="xc=pkx w=lw",
       lb={"xc": 0.0, "w": 0.0})

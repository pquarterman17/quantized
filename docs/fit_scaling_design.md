# Scale independence of the general curve-fit engine (BUG-047)

Covers `curve_fit`, `global_curve_fit`, their errors and `fit_bands`. Code:
`calc/fit_scaling.py` (units) and `calc/fit_difference.py` (difference steps).

## What was wrong

The Nelder-Mead simplex is sound. Two things around it were not:

* **absolute constants**: `xatol` 1e-10, `fatol` 1e-12, the 0.00025 first step of a start at 0, the 1
  in `nudge_inside` and `stalled_parameters`, `eps` in the logarithm of a bounded parameter and in R².
  On y of 1e-9 a zero-started line stopped 0.8 standard errors away, called converged; on 1e9 the budget burnt.
* **difference steps** proportional to `|p|` or grown against `‖y‖`. For a peak of width 0.05 at 1e5, or
  of height 20 on a baseline of 1e6, one step is wider than the peak or taller than the signal, and
  the errors came out up to 40 times wrong, or missing.

## Units of the solve

The model is always called with the caller's own x and parameters. The solve works in
`u = p / unit` and minimises `gain² Σ w (y - f)²`; every factor is a power of two, so scaling and
unscaling are exact. Nothing is assumed about the model: for any units the minima are the same.

**Ordinary data** (rms spread of y in 6e-5 .. 1.3e5 and largest |x| in 8e-3 .. 1.3e5) get units of 1 and
evaluate nothing extra: the solve is the previous one, bit for bit. Otherwise:

| Parameter | Unit |
|---|---|
| one bound | 1/2 to 1/4 of its distance from it: it is solved as a logarithm, whose 5 % first step is nothing near 1 unit |
| two bounds | 1: a logit is a pure number already |
| no bound | the change that would move the curve by the spread of the data, extrapolated from a small trial step (bisection on the size of the step); its own size if no step has a usable effect |
| ... started at 0 | the same, but enough to reach the data (an offset has its whole baseline to cover); the simplex's first step is one unit |

**Polynomials** (`calc/fit_poly_rescue.py`) are linear in their parameters and are solved exactly after the
simplex, in a centred basis and in the caller's units, bounds included. On ordinary data the simplex's
answer stands where it is at the optimum and has errors; on any other data, or x far from zero, the exact one is
always taken. Its covariance is exact too, so the difference steps below are not used for it.

A unit is never finer than 2^-16 of the start (else `xatol` is below its float spacing). Where every
non-zero start is less than 2^-16 of what moves the data (Ms = 0.001 for M of 1e6 A/m), none is in the data's units: all
units are then 1, as before. `gain` makes the
cost of order 1. Both are undone once: `params`, errors and covariance by the units; the variance factor by
`gain²`; everything else is computed from the caller's data and curve.

## Difference steps

Judged by what a step does to the curve, not by its length. The step is the previous one unless it moves the
curve by more than 1 % of its spread (0.1 % for the one-sided step of a band) in a parameter the
model is not linear in. Then it is cut to the effect where round-off and curvature balance,
`spread (eps ‖y‖ / spread)^(1/3)`. No step leaves the bounds. In a scaled solve a step grown past the parameter itself
that has an effect one way only (a decay that is over before the first point) is taken back, so the parameter is
undetermined, not precise; on ordinary data the rank test sees that.

* **Hessian errors**: a cut parameter takes steps of 0.05 of its standard deviation. Where the parameters are
  nearly dependent as well, there are none (NaN).
* **x far from zero** (more than 2^13 of its spans, e.g. epoch seconds): a slope and an intercept have
  almost the same column. Linear parameters are differenced over a wide step, exact to round-off, and the columns are
  brought to unit length before the rank test. Non-linear columns that differ by less than 1e-5 give no errors.
* **bands**, on any x, are blank as a whole, with a warning, where `J cov Jᵀ` may be round-off at any point; the
  prediction band is judged by its own, larger variance. A band's step is short, and the round-off of terms that
  cancel (a quartic on years) must not pass for curvature: a curvature below 1e-7 of its effect is not cut.

## Measured (against main at c41c8975)

* 1206 ordinary fits over the registry (catalogue and automatic starts, bounds, weights): parameters, flag
  and iterations bit-identical in all; errors and bands too, in 1200. The other six: SRichards1 (3), whose
  errors were up to 1e4 times too small (checked by hand differentiation; d ends within 1e-5 of 1, and other data there give
  errors still up to 4 times too small); DoniachSunjic (2), by 0.1 %; and a sawtooth
  sampled on its jumps (1), which has no derivative.
* 1200 random fits over the registry, x units 1e-9 .. 1e9, y units 1e-9 .. 1e12, automatic starts: 930 reach the best
  known fit and say so (main 707, and none of those is lost), with 2500 evaluations a fit (main 10 400). Many of the rest are models that are
  not the same model in other units.
* 528 peaks, steps and decays at 0 to 1.7e9 spans, baselines to 1e7: all errors within 2 % of exact derivatives (main:
  222); bands within 10 % in 522 and blank in 6 (main: 243 right, 168 missing, 117 wrong).
* Offsets started at 0 (decay, peak, step; baselines -3 to 13 amplitudes): 840 of 840 in seven other pairs of units, 86 of 120 at unit scale.
* Amplitudes started at 0 (saturation, decay, peak): 493 of 504 there (main 402).

An earlier version of this work had some fifteen more rules and thresholds. Measured side by side on all of the
above it did no better, so they are gone. Switched off one at a time, eight of twelve changed no fit, error or band there. Before
adding one back, show the measurement it improves.

## What stays wrong

* **The first step of a position is 5 % of its value.** A peak much narrower than that (seconds wide on
  epoch seconds, a line a few tenths wide at 1e4) can be thrown off the data and the fit stop there, called
  converged. As before; needs its own change.
* **Ordinary data are not improved**: an offset started at 0 more than a few amplitudes from its baseline
  still fails there in a third of the cases, while the same data in other units succeed.
* **Inseparable parameters** are not named (their errors are missing or huge).
* A parameter with **one bound far away** (a width of 1e-9 bounded at -1) is not resolved by the logarithm.
* A **tiny parameter bounded at 0 on ordinary axes** (1e-23) is moved to 1e-3 before the fit.
* The band of a **position near 0 on a baseline of more than 1e4 spreads** can be too wide: its step is lost in round-off.
* `errorsHessian` of a narrow peak on a slope more than about 2000 spans from zero is missing; the default errors are right.
* **Weights so small** that the weighted sum of squares is below 2e-16 count as ordinary for the solve; R² and the
  worse-than-a-constant test, wrong there before, now judge the data by their own round-off.
* **Starts decades off** take another path in other units, and which of them succeed changes: 500 fits from the catalogue
  starts reach the best fit and say so in 290 (main 277), 15 that main fitted are lost, and 13 are called converged at a
  wrong answer (main 29). `Debye+Einstein` on y of 1e-6 starts with amplitudes of 1 whatever the data: R² 0.99 in place of 0.997.
* `surface_fit`, `peak_fit` and `auto_guess` do not use this engine.

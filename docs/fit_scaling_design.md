# Scale independence of the general curve-fit engine (BUG-047): design

Covers `curve_fit`, `global_curve_fit`, their covariance and `fit_bands`.
Status: design, reviewed before implementation (review log at the end).

## 1. What was measured first

On the current engine, own-start fits of a line, a decay and a peak (2 % noise):

| Data | Result today |
|---|---|
| y about 1e-9 or smaller | the start values come back, `exitFlag` 1 |
| y about 1e9 or larger | budget burnt (20 000 evaluations), `exitFlag` 0 at the optimum; a zero start can stop 76 standard errors away, `exitFlag` 1 |
| y or x between about 1e-3 and 1e6 | correct |
| line on x = 1.7e9 + 0..1 | parameters right to 0.002 standard errors; errors NaN |
| peak, width 0.05, at 1550 / 1e4 / 1e5 / 1e6 | parameters right; position error wrong by 0.9 % / 37 % / 12 times / NaN |
| peak of 20 on a baseline of 1e5 / 1e6 | parameters right; errors wrong by 28 % / NaN |

So the simplex itself is sound. Two separate things are wrong: **absolute
constants** (`xatol` 1e-10, `fatol` 1e-12, the 0.00025 step of a zero start, the
1 in `nudge_inside` and `stalled_parameters`, `eps` in the log transform and in
the R² denominator, the Hessian step floor), and **difference steps** in the
covariance that are proportional to `|p|` or to `‖y‖` where neither is the
relevant length. They get separate, separately gated remedies.

## 2. What is scaled

The solver never sees x. It sees parameters and one number, the cost. So nothing
is done to x or y; the model is always evaluated on the caller's own x with
parameters in the caller's own units.

* **Parameter units `S`**: one per parameter. The solve works in `u = p / S`,
  with start `p0 / S` and bounds `lo / S`, `hi / S`. The model seen by the solve
  is `u -> f(x, S*u)`.
* **Cost gain `G`**: one number. The solve minimises `G² Σ w (y - f)²`.

Every `S` and `G` is an exact power of two, so scaling, unscaling and every sum
of squares are exact (no rounding, barring overflow) and cannot change a
comparison the simplex makes.

This is a change of units, not a claim that the model has a scaling symmetry.
Offsets, logarithms, powers and positions need nothing special, because the
model is still called with the true x and the true p: for any `S` the scaled
problem has the same minima as the original.

### Where the units come from

`ordinary` data (section 3) get `S = 1`, `G = 1`. Otherwise:

* `S_k = 1` for a held parameter and for a non-zero `|p0_k|` in `[2^-10, 2^10]`.
* **The probe**, for the others. `P_k` is the change of `p_k` that would move the
  curve by the spread of the data, extrapolated from the effect of one small
  change at the start. The size of that change is searched for, by powers of two,
  until its effect lies between 1e-6 and 1e-2 of `max(rms f(p0), spread)`. No list
  of plausible sizes and no linearity test: both picked wrong units in review.
  A trial outside the bounds, undefined or raising counts as too large. Normally
  one or two evaluations, at most 12; if no size qualifies, `S_k = 1`.
* `p0_k = 0`: `S_k = P_k`.
* `p0_k` outside the band, `U_k` the power of two with `|p0_k| / U_k` in `[2, 4)`:
  `S_k = P_k` clamped between `min(1, U_k)` and `max(1, U_k)`. **The start alone never
  sets the unit.** `xatol` is `1e-10 S`, so a unit taken from a start 1e8 above the
  optimum would stop the simplex early and call it converged, and one taken from
  a start far below would put `xatol` under the float spacing and burn the budget.
* If the start is more than `2^20` units from its nearest bound (a width of 1e-9
  with a lower bound of -1), the log coordinate cannot resolve that unit. The
  whole fit then uses `S = 1`, i.e. today's behaviour, rather than a partial one.
* `G`: 1 while the weighted mean square of `y` about its mean, `q`, is at least
  `2^-20`; otherwise the power of two with `G² q` in `[1, 4)`. Large costs need
  none: `function_tolerance` already has a relative floor.

Data whose sum of squares about the mean is only round-off (`negligible_ss`, the
existing test in `fit_metrics`) are constant: spread 0, ordinary, `G = 1`.

### Where it is applied, and undone

Once, in `curve_fit` / `global_curve_fit`, after validation and before
`nudge_inside`; undone after the last guard has run. Everything between runs
unmodified on the scaled problem.

| Returned | How |
|---|---|
| `params`, shared `value` | `S * u` (exact) |
| `errors`, `errorsJtj`, `errorsHessian`, shared errors | `S * err_u` |
| `covar` | `S_i S_j cov_u[i,j]`, off-diagonals included |
| variance factor inside the covariance | `G² s²` (`G²` for absolute weights), cancelling the `G²` in `JᵀWJ` |
| `residuals`, `yFit` | from the caller's model and data at `params`: never scaled |
| `chiSq`, `chiSqRed`, `SSR`, `RMSE`, `MSE`, `obsVar`, AIC, AICc, BIC, logLik | from the unscaled residuals and the caller's weights |
| `R2` (each data set's own, in a global fit) | from unscaled sums. The denominator floor `eps` is kept only where `SStot` is itself round-off of the data |
| global `chiSqRed` | from the unscaled cost (`cost / G²`, exact) |
| `exitFlag`, `nIter` | dimensionless |
| start value quoted in a warning, bound quoted by `unconverged_reasons` | times `S` |

## 3. Ordinary data: the identity

Decided from the data alone (never from the start or the outcome), over points
with non-zero weight: `spread` = rms of y about its mean, `X = max|x|`.

> ordinary = spread and X both in `[2^-10, 2^17]` (about 1e-3 to 1.3e5); a zero or
> non-finite value counts as inside.

Then `S = 1`, `G = 1` (unless tiny weights put `q` below `2^-20`), no probe is
evaluated, the caller's model is called directly, and each multiplication by 1.0
is exact, so **every returned bit and the number of model evaluations are those
of the previous engine**. A global fit is ordinary when every data set is.

A consequence, on purpose: on ordinary data an odd start (a time constant of 1e-9
on an axis of order 1) behaves exactly as before.

## 4. Covariance steps (independent of `S` and `G`)

Parameters and flag are never affected; only errors, covariance and bands.

* **Baseline.** The Jacobian step grows until its effect is a set fraction of
  `‖√w y‖`. When that norm exceeds `2^11` times the norm about the mean (each data
  set's own mean in a global fit), the latter is the reference, but not below
  `1e5 eps^(2/3) ‖√w y‖` (round-off).
* **Position.** A step of `6e-6 |p|` may be wider than the feature a parameter
  locates. The central difference already has `r(p+h)`, `r(p)`, `r(p-h)`; the ratio
  of second to first difference measures curvature with no new evaluation. Above
  `2^-6` (a derivative error above 4e-5) the step is divided by 8 and re-measured, while
  its effect stays above round-off. Armed only when `max|x|` exceeds `2^10` median
  point spacings (a resolved feature cannot be narrow enough otherwise), on a
  large baseline, or on non-ordinary data.
* **Large offset** (`max|x| > 2^13 span`). A parameter whose response is linear to
  1e-9 over a step of `|p|/4` (slope, intercept) gets that wide step: at x = 1.7e9
  such columns agree to 1e-10 and need every digit.
* **Rank.** On non-ordinary or large-offset data the columns are brought to unit
  length before the singular-value test, so units alone are never a rank
  deficiency. The threshold stays `eps max(shape)`. On a large offset, columns from
  non-linear differences (good to about 1e-9) must also keep more than 1e-9 of
  their length after the linear columns are projected out, else the errors stay
  undefined.
* **Hessian** (`errorsHessian`): the numerical Hessian's step for a parameter
  whose Jacobian step was reduced is ten times that reduced step.

`fit_bands` keeps its forward step `max(1e-7 |p|, 1e-10)` and switches to the
Jacobian above when that step is seen to be too wide (same curvature test, armed on
a finely spaced or far-offset grid) or when a parameter and its standard error are
both below 1e-7. If that Jacobian is not finite (the band has no bounds to stay
inside) the forward step stands. On a large offset `J cov Jᵀ` cancels terms of size
`(x/span)²`; grid points where round-off exceeds 1 % of the variance get NaN,
never a made-up width.

## 5. Guards that stay as they are

| Guard | Why it needs no change |
|---|---|
| R² below 0 forces `exitFlag` 0 | Same test, same place. Its "are the data constant" condition compared `SStot` with `eps`, which switched it off for data of 1e-10; it now also runs whenever `SStot` is above the round-off of the data. (The global fit never had this guard and does not get it here.) |
| `stalled_parameters` | Runs as today, in the caller's units. On scaled data it runs a second time in the solver's units, and either verdict fails the fit: it can only get stricter. |
| non-finite model at the solution | tested on the unscaled curve |
| wall handling (NaN, inf, exceptions) | in the cost, unchanged |
| `nudge_inside` | same code, given `u`: a 1e-9 start above a zero bound is 2 units above it |
| start fallbacks, pole collapse, peak-range notes | see only the returned result |
| under-determined / exactly determined | count points, no scale |

No guard is removed or relaxed.

## 6. Out of scope, and what stays wrong

* no new convergence classification and no change of what `exitFlag` means;
* no polish, restart or second minimiser: one simplex run, as today;
* **no warning for inseparable parameters** (a BUG-047 case): that stays open and
  needs its own design;
* a collapsed fit that ordinary data report as converged (R² of 0 or above) is
  still reported so, now at every scale alike;
* **a start of order 1 on data of 1e-9 or 1e9** (a catalogue start used on such
  data) keeps `S = 1`: the fit does what it does today. The scale claims are for
  starts expressed in the data's own scale, or zero;
* **an unweighted global fit mixing data sets of very different size**: the small
  set is below the round-off of the pooled cost, so its parameters are not
  determined by it. Its R² now says so; weights are the remedy;
* a small peak on a steep slope sampled coarsely (the slope is the data's spread);
* `surface_fit`, `peak_fit` and `auto_guess`, which do not use this engine;
* reparametrising a fit on offset x. A position started exactly 5 % away steps
  outside a narrow feature at 1.7e9; such a fit fails as it does today.

## 7. What will be proved

1. Ordinary fits of every registered model, bit for bit against a frozen copy of
   the previous engine run in the same process (last bits of `exp` differ between
   CPUs, so frozen numbers could not be compared exactly on another machine).
2. x and y scales 1e-9 to 1e9: parameters, errors, R², flag equal to the
   transformed unit-scale result; no fit goes from failed to converged unless it is
   at the reference optimum, including starts 1e±6 and 1e±9 away.
3. Every BUG-047 case against scipy on a problem rescaled by hand.
4. Evaluation counts against the frozen engine: fit, bootstrap, batch, global.

## 8. Design review log

Two independent reviews before any engine code. Changes they forced:

| Finding | Change |
|---|---|
| Unit from `|p0|`: starts 1e6 or more above the optimum stop early, flag 1; starts far below burn the budget | the probe sets the unit, `|p0|` only bounds it |
| Fixed list of probe steps misses cubic and decay units; aliasing passes the linearity test | search on the size of the effect |
| Constant data (0.1 repeated) have a round-off spread, got a huge `G`, failed as R² < 0 | `negligible_ss` |
| A bound 1e9 units away makes the log coordinate useless: false convergence | whole fit falls back to today's units |
| Scaling `stalled_parameters` relaxed it | both checks run |
| Bit identity claimed too widely; gates tripped by XRD, Raman and R(T) data | gates raised, claim narrowed |
| `max|x|/span` misses narrow features on wide axes; pooled mean in global baselines | curvature is the test; each data set's own mean |
| 1e-9 rank threshold rejected a peak on a slope | applied after projection |
| Bands: 0 width by cancellation at 1.7e9, NaN outside a domain | NaN on cancellation; forward-step fallback |
| Mixed-size global fits; unit starts on tiny data | listed as not solved |

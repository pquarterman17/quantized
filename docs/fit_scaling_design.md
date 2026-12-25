# Scale independence of the general curve-fit engine (BUG-047): design

Covers `curve_fit`, `global_curve_fit`, their covariance and `fit_bands`.
Status: implemented in `calc/fit_scaling.py` (units) and `calc/fit_difference.py`
(difference steps). Review log at the end.

## 1. What was measured first

On the current engine, own-start fits of a line, a decay and a peak (2 % noise):

| Data | Result today |
|---|---|
| y about 1e-9 or smaller | the start values come back, `exitFlag` 1 |
| y about 1e9 or larger | budget burnt (20 000 evaluations), `exitFlag` 0 at the optimum; a zero start can stop 76 standard errors away, `exitFlag` 1 |
| y or x between about 1e-3 and 1e5 | correct for these three; zero-started parameters on y of 1e3 to 1e5 can stop early (section 6) |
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

* `S_k = 1` for a held parameter, and for a bounded one whose start is in
  `[2^-10, 2^10]`.
* **The probe**, for the others. `P_k` is the change of `p_k` that would move the
  curve by the spread of the data (both about their mean: far from x = 0 a slope moves the
  data mostly as a whole, which the intercept takes up), extrapolated from the effect of one small
  change at the start. The size of that change is searched for, by powers of two,
  until its effect lies between 1e-6 and 1e-2 of `max(rms f(p0), spread)`. No list
  of plausible sizes and no halving test: both picked wrong units in review.
  A trial outside the bounds, undefined or raising counts as too large. Usually
  one or two evaluations, at most 12; if no size qualifies, `S_k = 1`. One more
  evaluation, a large change, tells whether the model is **linear** in `p_k`.
* `p0_k = 0`: `S_k = P_k`.
* unbounded and linear (an amplitude, a slope, an offset): `S_k = P_k`, wherever
  the start is; the extrapolation is exact.
* otherwise, with `U_k` the power of two with `|p0_k| / U_k` in `[2, 4)`: `P_k` clamped
  between `min(1, U_k)` and `max(1, U_k)`, or 1 when the start is in the band. **The
  start alone never sets the unit.** `xatol` is `1e-10 S`, so a unit taken from a start
  1e8 above the optimum would stop the simplex early and call it converged, and one
  taken from a start far below would put `xatol` under the float spacing and burn
  the budget.
* never below `2^-16 U_k` for an unbounded parameter: a finer unit puts `xatol` below
  the float spacing of the start itself (an offset of 1e9 under a signal of 1).
* A bounded parameter is solved as a logarithm, whose tolerance is already
  relative. Its `P_k` is measured against the curve at the start (about its mean) instead of the
  data, so a wrong amplitude does not shrink the unit of a width.
* A bounded start between 1/8 and 8 units from its bound gets a finer unit, 8 to 16 of which
  reach the bound: the simplex steps by 5 % of the logarithm, and near 1 unit that is nothing.
* A start of exactly 0 takes a first step of 0.00025 units. For an unbounded parameter the
  model is linear in, the unit is therefore 2^12 times the probed one, so that step moves the curve by
  about its spread. For a pure offset it is as far as the data lie from the start:
  it has a baseline to cover. Swept over 2310 fits, any shorter step does worse.
* A parameter behind an amplitude started at 0 has no effect there. It is measured in a second
  pass, with every zero start of a linear parameter moved by its unit; the rule for starts near a
  bound is not applied to it, since a small first step suits a parameter that has no effect yet.
* If every non-zero start of a parameter the model is linear in lies `2^14` times or more below its unit, the start is
  not in the data's units, and the first steps would be under the tolerance. The whole fit then uses `S = 1` too.
  One such start alone (a susceptibility of -1e-5 beside a moment of 5e5 A/m) is a small value, not a foreign one.
* If a start is more than `2^10` times the larger of its unit and its own size from its
  nearest bound (a width of 1e-9
  with a lower bound of -1), the log coordinate cannot resolve that unit. The
  whole fit then uses `S = 1`, i.e. today's behaviour, rather than a partial one.
* `G`: 1 while the weighted mean square of `y` about its mean, `q`, is at least
  `2^-28`; otherwise the power of two with `G² q` in `(1/4, 1]`. Large costs need
  none: `function_tolerance` already has a relative floor.

Data whose sum of squares about the mean is only round-off (`negligible_ss`, the
existing test in `fit_metrics`) are constant: ordinary
as far as the spread goes, with `G` taken from their own size.

### Where it is applied, and undone

Once, in `curve_fit` / `global_curve_fit`, after validation and before
`nudge_inside`; undone once the simplex has stopped, for the parameters, and after the
covariance for the errors. The solve and the difference steps between run unmodified on the
scaled problem; the guards after it see the caller's values (section 5).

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

> ordinary = spread in `[2^-14, 2^17]` (6e-5 to 1.3e5) and X in `[2^-7, 2^17]` (8e-3 to
> 1.3e5); a zero or non-finite value counts as inside. x further than `2^13` spans from zero (epoch
seconds) does not make data non-ordinary by itself, and the spread may then be as small as
`2^-20` (1e-6, with `G = 1` down to `q = 2^-40`): there the solve is limited by the model's own round-off,
which no unit helps, and stays as it was.

Then `S = 1`, `G = 1` (unless tiny weights put `q` below `2^-28`), no probe is
evaluated, the caller's model is called directly, and each multiplication by 1.0
is exact, so the solve is the previous one: **parameters, flag, iteration count and
every statistic are bit-identical**. So are errors, covariance, bands and evaluation
counts, unless a gate of section 4 opens (a band on a grid zoomed into a plateau changes by round-off; a peak at
1550 of width 0.05 is ordinary data; its position error changes by 0.9 %). A global
fit is ordinary when every data set is.

A consequence, on purpose: on ordinary data an odd start behaves exactly as before.
See the tiny bounded parameter in section 6.

## 4. Covariance steps (independent of `S` and `G`)

Parameters and flag are never affected; only errors, covariance and bands.

* **Baseline.** The Jacobian step grows until its effect is a set fraction of
  `‖√w y‖`. When that norm exceeds `2^11` times the norm about the mean (each data
  set's own mean in a global fit), the latter is the reference, but not below
  `1e5 eps^(2/3) ‖√w y‖` (round-off).
* **Position.** A step of `6e-6 |p|` may be wider than the feature a parameter
  locates. The central difference already has `r(p+h)`, `r(p)`, `r(p-h)`; the ratio
  of second to first difference measures curvature with no new evaluation. Above
  `2^-6` (a derivative error of about 2e-4) the step is divided by 8 until it is well
  below that (`2^-12`), while its effect stays above round-off. The first
  step stands where the model is not smooth: at a kink the effect falls with the step
  but the bend does not; a jump has an effect independent of the step, until effect or
  bend vanish at once (1e4 times) when it is no longer crossed. Where no step
  is both narrow and resolved, the narrowest is used: a parameter with next to no
  effect must not get an invented one. Armed when `max|x|` exceeds `2^7`
  spans and on a large baseline; on non-ordinary data also for a step that grew past the
  parameter itself. Where a bound is nearer than one step, the
  one-sided difference is compared with the widest central one the box allows, and
  replaced if they disagree. A parameter exactly on its bound keeps the one-sided step.
* **Linear parameters** (a slope, an intercept, an amplitude), on a large offset
  (`max|x| > 2^13 span`) or baseline, get a central difference wide enough to move the curve
  by its spread, if the model is linear over it to 1e-9: at x = 1.7e9 the columns of a line
  agree to 1e-10 and need every digit. The effect sets the width, not the value of the
  parameter, which can be near 0 by chance.
* **Rank.** On a large offset the columns are brought to unit length before the
  singular-value test (elsewhere the units `S` see to that; if
  the test fails in them it is repeated in the caller's units, as it was), with the threshold still
  `eps max(shape)`; and what the linear columns leave of the
  non-linear ones must exceed five times their error, which is measured there with a
  second step: the round-off of the model itself (a phase of 1e6 radians) does not show in
  the data. On a large
  baseline without an offset, the errors are undefined also when the least determined
  combination of parameters is no larger than the round-off of the columns in it.
* **Hessian** (`errorsHessian`): on a large offset, or when a Jacobian step was
  reduced, the second differences are taken along the axes of the Jacobian covariance,
  because the parameters themselves can be nearly dependent there. They are used only
  if steps of 0.05 and 0.0125 standard deviations agree within 3 %, and not for a
  bounded parameter known to worse than a factor e (one on its bound). Otherwise, and
  everywhere else, it is the previous code; on scaled data that runs in the solver's
  units and is the transform of the unit-scale value.

The wide step and the probe may leave a strict model's domain; NaN or an exception there
discards them. The other steps are no wider than before. Every search for a step ends
after 24 tries.

`fit_bands` keeps its forward step `max(1e-7 |p|, 1e-10)`, parameter by parameter, unless that
step is seen to be too wide (the curvature test at `2^-9`; one evaluation, only for a step
above 1/64 of the standard error). Then it is shrunk. That covers a position far from
zero and a time constant for which 1e-10 is wide, and leaves a slope of 1e-9, for which it
is not, alone. On a grid where the curve lies on a baseline of more than `2^11` of its spreads,
a step whose effect is below the geometric mean of round-off and spread first grows to about that
effect, or to 1/1024 of the standard error; otherwise a band's step never grows. If the model raises at a trial step
(a band has no bounds to stay inside) the forward step stands; where it is NaN the step is
narrowed further.

**Far from x = 0** (`2^13` spans, or a single point beyond `x = 2^13`) `J cov Jᵀ` cancels. A
limit is NaN where a bound on its round-off, or the largest change of the variance on the
grid when every step is taken 0.6 times as wide, exceeds 10 % of the variance; prediction limits survive where the
scatter of the data dominates that. Most such bands used to be missing,
because the errors were; the bound is cautious, and parts of some usable ones (a line at
4e6 spans, right to 2 %) are now blank. On other data nothing
is blanked: nearly dependent parameters (`ExpDecay1`) keep a band that can be far too
wide, as before, because the bound cannot tell it from the right band of a quartic.

## 5. Guards that stay as they are

| Guard | Why it needs no change |
|---|---|
| R² below 0 forces `exitFlag` 0 | Same test, same place. Its "are the data constant" condition compared `SStot` with `eps`, which switched it off for data of 1e-10; it now also runs whenever `SStot` is above the round-off of the data. (The global fit never had this guard and does not get it here.) |
| `stalled_parameters` | Runs as today, in the caller's units. On scaled data it runs a second time in the solver's units, and either verdict fails the fit: it can only get stricter. |
| non-finite model at the solution | tested on the unscaled curve |
| wall handling (NaN, inf, exceptions) | in the cost, unchanged |
| `nudge_inside` | same code, given `u`: a 1e-9 start above a zero bound is 2 units above it |
| start fallbacks, pole collapse, peak-range notes | see only the returned result (one constant there is absolute, see section 6) |
| under-determined / exactly determined | count points, no scale |

No guard is removed or relaxed.

## 6. Out of scope, and what stays wrong

* no new convergence classification and no change of what `exitFlag` means;
* no polish, restart or second minimiser: one simplex run, as today;
* **no warning for inseparable parameters** (a BUG-047 case): that stays open and
  needs its own design;
* a collapsed fit that ordinary data report as converged (R² of 0 or above) is
  still reported so, now at every scale alike;
* **a start that is not in the data's own units.** On large data (every non-zero start of a parameter the model is linear in 2^14 times or
  more below its unit) the whole fit is solved as before. On small data (a start of 1 for y of 1e-9) units are used:
  of 800 fits from catalogue starts at y times 1e-9 and 1e-6, 166 that failed before are right and 30 that were right fail; wrong ones
  called converged fall from 161 to 17. A position or width started at 1 on an axis of 1e-9 does what it does today;
* **the note that an automatic start fitted poorly** (`fit_start_fallback.RUNAWAY`) calls any parameter
  above 1e6 times its catalogue start a runaway, so a right fit with an amplitude of 1e9 can carry the note, and
  `exitFlag` 0 from the second fit. The predicate is unchanged; it is met more often now that such fits succeed;
* **a non-linear tie between parameters of 1e-9** (`tied_curve_fit`): the tie is differentiated with a step of
  at least 1e-9, so the errors of the tied parameters are wrong there, as before;
* **an unweighted global fit mixing data sets of very different size**: the small
  set is below the round-off of the pooled cost, so its parameters are not
  determined by it. Its R² now says so; weights are the remedy;
* **a tiny parameter bounded at 0 on ordinary axes** (a moment of 1e-23 J/T, a rate
  of 1e-9): `nudge_inside` still moves its start to 1e-3. Probing such starts was tried
  and changed ordinary fits (`Asym2Sig` from its automatic start), because guesses
  leave round-off values beside bounds too. Without the bound such a fit works;
* **ordinary data are not improved either.** `Ms tanh(H/H0) + chi H + c` with chi and c
  started at 0, field to 7e4 Oe: at y of 1e4 to 1e5 some fits (3 of 20 single, 4 of 5
  shared global) stop 7 to 9 standard errors away with flag 1, as they always did; at
  1e6, where units apply, none do. Lowering the upper limit of the ordinary range
  would extend that to y above 1e3, at the price of changing such fits;
* **narrow features on an axis that starts near zero** (a line 0.3 wide at 99500 on 99000
  to 1e5): the position error can still be off by a factor of 2, as before (4.6 for a width of 0.13). Running the
  curvature check on every finely sampled axis corrected these, but it reached models
  with kinks and jumps and each repair brought another case. It is left for a change of
  its own;
* **evaluations on small data.** Below the ordinary range the old tolerances were loose
  (1e-10 absolute on a parameter of 1e-6), so fits stopped early; they now meet the
  same relative tolerance as data of order 1 and cost what those cost. Against the
  old engine that is 1.7 times for a line at 1e-6 and up to 2.4 times for its
  bootstrap refits, and 0.6 times over the whole scale sweep, where the old engine
  often burnt its budget;
* **a start that fails at unit scale now fails in other units too**, even where the previous
  engine was lucky there, and like at unit scale the fit can be called converged. Seen
  with an offset started at 0 on x outside the ordinary range, for a logistic bounded at 0 whose
  amplitude starts 5 or more times too small (8 of 8 before, 1 to 4 now), and on y of
  1e-6 for a decay on a baseline of 5000 amplitudes (6 of 6 before, 3 to 4 now). Starting the
  offset at the mean of y avoids them, as the registry's automatic starts of these models do;
* **the model `y = c` with c typed as 0 on small or large data** finds c but can report `exitFlag` 0: its R² is
  0 less round-off, and the guard asks for 0 or above. From any other start it is flagged as at unit scale;
* **a parameter without effect on ordinary data** (a decay over before the first point)
  can still get a small invented error, because its difference step grows past the
  parameter. Checking those steps too changed one registered model's errors and cost
  six others up to 13 % more evaluations, so it is done on non-ordinary data only;
* **the band of a frequency and phase between about 1e3 and 8192 spans from zero**: the
  errors are right, the band is up to about 120 times too wide (it was up to 1500 times). Beyond that,
  a band on a grid wider than the data can escape the blanking test, which counts spans of the grid
  (`tanh + slope x + c` at 1e4 spans, grid 3 times the data: 1.3 times too wide, as before);
* a small peak on a steep slope sampled coarsely (the slope is the data's spread);
* `batch_fit` and `global_fit` with `weights="1/y2"`: `y²` has an absolute floor of 2e-16 there, so
  for y below about 1e-8 the weights become uniform, as before;
* `surface_fit`, `peak_fit` and `auto_guess`, which do not use this engine;
* **a fit on x far from zero.** Down to a spread of 1e-6 in y its parameters and flag are
  what they were; below, it is solved as at unit scale. Either way the
  flag can be 0 at the right answer: with x = 1.7e9 the model is good to 1e-7, the
  tolerance on the cost is finer. Only the missing errors are repaired. A peak much
  narrower than 5 % of its position can also stop near, not at, the optimum;
* **random starts decades from the optimum.** The simplex takes a different path in
  other units, so which of them succeed changes. Over 4257 fits with starts 0.5 to 9
  decades off, 479 that failed now reach the optimum and 35 that reached it no longer do;
  wrong fits reported as converged fall from 587 to 373 (328 at unit scale).

## 7. What will be proved

1. Ordinary fits of every registered model, bit for bit against a frozen copy of
   the previous engine run in the same process (last bits of `exp` differ between
   CPUs, so frozen numbers could not be compared exactly on another machine).
2. x and y scales 1e-9 to 1e9: parameters, errors, R², flag equal to the
   transformed unit-scale result; no fit goes from failed to converged unless it is
   at the reference optimum, including starts 1e±6 and 1e±9 away.
3. Every fixed BUG-047 case, against scipy on a problem rescaled by hand where it has a
   numerical answer.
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

Found while implementing: an in-band start of a linear parameter also needs the
probe (a slope started at 2e-3 on data of 1e-9); units on offset x only reshuffle
which fits meet the tolerance, so they are not applied there.

Code review, round 1 (two reviewers): an endless step search on a NaN parameter, a
trial step outside a strict model's domain raising out of the fit and of the band,
`errorsHessian` 1000 times too small for a frequency far from zero, isolated band
points (withdrawn in round 2: it blanked right bands), and the evaluation cost on small data. All
fixed or listed in section 6; each has a test in `tests/test_calc_fit_scale_edges.py`.

Round 2: blanking of bands on ordinary data removed; an overflow of a bounded
parameter inside a scaled solve is a wall instead of an exception; `exp` overflowing in the new Hessian steps when a parameter sits on a
one-sided bound, taking the fit down. All fixed. Tiny bounded parameters on ordinary
axes are still moved to 1e-3: listed in section 6. 5700 random ordinary fits: no unexplained difference; all
215 errors that changed moved towards the analytic value.

Round 3: the over-wide step survived where a position is bounded to the x range (its
error 9 times too large, as before); constant tiny data returned their start; one test
demanded a settled flag that the last bits decide; and the Hessian along the covariance
axes, used on all scaled data, was up to 5 times too small for strongly correlated
parameters. It is now confined to offsets and reduced steps, and checked. All fixed.

Round 4: bands borrowed the fit's step search, which grows a step until it has an effect;
on a grid of only the plateau, a decay time of 1e-9 made them 1e5 times too wide. They now
have their own rule (section 4). Wording of the claims narrowed; failures of ordinary
size listed in section 6.

Round 5: the rank test on normalised columns and other rules that applied only to
scaled data hid that a parameter was undetermined, which unit-scale data showed; they
now apply on large offsets only. A NaN or a single point in a band's grid no longer
switches its checks off.

Round 6: a separate step rule for tiny parameters in bands lost a drift of 1e-9 on a
baseline of 5e6 in round-off (up to 12 times too wide); the curvature test alone is enough,
so the rule is gone.
Smaller steps on a baseline carry more round-off, which made redundant parameters look
determined; and a step shrunk at a kink or jump of a sawtooth gave a meaningless
derivative. Both have tests.

Round 7: the rule that recognises a jump also stopped at a peak a few widths from the ends
of its grid. Fixed, and the curvature check, until then armed on every finely sampled
axis, was confined to data away from zero, large baselines and scaled data: the solve had
been stable since round 2, all later findings were in this part.

Round 8: one case, in the solve: a slope started at 0 on x far from zero got a unit that
counted its moving the data as a whole, never moved, and was called converged at R² = 0.
The probe now measures effects about their mean. Otherwise wording and an unused argument.

Round 9: on x far from zero the errors of a line whose intercept ended near 0 were missing,
because the wide step was a fraction of the intercept.
And a position and width bounded at 0 got no unit when the peak stood on a baseline of 1e3
amplitudes or more, because the curve they were measured against included the baseline.

Round 10: that error had been assumed (1e-7), and a frequency beside a phase at 1e6 spans
got an error 50 times too small.
A sweep after it (nine shapes, 2900 fits at 1e2 to 2e9 spans, against the same data moved
to x = 0) found no determined parameter with a wrong error, where the previous engine had
wrong or missing ones in 60 %; and one exception, a singular matrix in the Hessian along
the covariance axes, now caught. One effect split over two positions can still look
determined between 128 and 8192 spans, less often than before.
On x far from zero the previous engine is right down to y of 1e-6, and units there cost the
flag in half the fits; the unchanged range now reaches that far.

Round 11: bands far from zero were tested for round-off but not for the error of their
difference columns (a power law beside a peak at 1e6 spans: 40 times too wide); and a
position-like constant with a unit 1e11 times another lost all errors to the rank test.

Round 12: nothing at medium or above from either reviewer; two entries of section 6 made exact.

Round 13: a decay or Curie-Weiss law bounded at 0 with its offset started at 0 failed on small
y (0 of 16 seeds, R² near 0, called converged; 16 of 16 before and at unit scale). The
bounded amplitude started about one unit from its bound, where its logarithm is near 0 and
the first step almost nothing. The earlier Pseudo-Voigt entry of section 6 was the same. With
an offset below 0 or a larger baseline some of these still failed, which the longer first step of a
zero start repairs. Second finding: on a baseline of 1e4 spreads or more the band of a
curve whose position ends near 0 was too wide, because a step of 1e-7 of that position is lost in the
round-off of the baseline. There the band step now grows.

Round 14: that step was first set to 1/1024 of the standard error outright, too wide for a parameter known to
worse than about 100 % (bands up to 145 times too wide where they were right before). It now grows only as far
as round-off asks: 9 of 376 such bands are more than 10 % off, against 27 with the old steps. The rule for starts
about one unit from a bound left out starts of exactly 0, and an offset started at 0 with a bound a little
beyond it failed the same way (0 of 8 seeds, 8 before); it now covers them (479 of 480 fits right).

Round 15, errors and bands: nothing at medium or above in some 40 000 fits; the exceptions in section 6
and the CHANGELOG made exact. On baselines above 1e8 spreads single bands can still be up to 2.7 times off.

Round 15, solve: a peak on a baseline of 5 to 40 amplitudes with its offset started at 0 failed on small y
(0 of 8 seeds, 8 before). The first step of the offset was capped by the size of the curve at the
start, which does not contain the baseline. And an amplitude started at 0 hid the position and width
behind it, which then kept unit 1 on an axis of 1e6. With the step taken from the data and the second
pass, 89 to 92 % of three sets of 2310 fits with zero-started offsets (12 models, baselines of -30 to 40 amplitudes,
amplitudes from 0 to right, 7 pairs of units) reach the optimum; 76 % did before (one set),
41 to 44 % with the previous engine, 31 % at unit scale. The entry on baselines of 100 amplitudes is gone.

Round 16, solve: fits with an amplitude started at exactly 0 on its bound of 0 were right in 1464 of 1792
(8 models, 4 baselines, 7 pairs of units); 1026 with the previous engine, 1603 at unit scale. Parameters
measured in the second pass were also moved away from a small first step, which suited them. Without that it is
1590, and the fits of round 15 are unchanged.

Round 16, whole pipeline: `Langevin + Background` on M in A/m from its automatic start (0.001, 0.001, 0) stopped at
Ms = 0.001, called converged (0 of 12 right, 10 to 12 before). So did polynomials started at 1 on y of 1e6: 40 of 800 fits
from catalogue starts at y times 1e6 and 1e9 were right before and not now. Such starts are now solved as before, and none is lost.
A mutation run found rules no test noticed; `tests/test_calc_fit_scale_rules.py` holds one test for each.

Round 17: that rule first looked at each parameter alone, so a typed susceptibility of -1e-5 beside a right
moment switched units off for the whole fit (3 of 12 right, as with the previous engine; 12 of 12 at unit scale). It
now asks whether any start is in the units of the data; 12 of 12 are right, and the fits of round 16 are unchanged.

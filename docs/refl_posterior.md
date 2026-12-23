# Error bars of a reflectivity fit: the three samplers

`POST /api/reflectivity/dream` takes `method`:

| method | what it is | module |
|---|---|---|
| `dream` (default) | bumps' DREAM, as before | `calc/refl_dream.py` |
| `importance` | importance sampling about the fit, checked by Pareto k | `calc/refl_posterior_is.py`, `calc/refl_psis.py` |
| `nuts` | No-U-Turn sampler on the exact gradient | `calc/refl_posterior_nuts.py`, `calc/refl_nuts.py` |

All three use the same model, likelihood (`exp(-chi2/2)`, dR taken at its word) and uniform prior
inside each free value's limits, and return the same result shape.

## Which to use (measured; details below)

- **`importance` first.** Where the fit converged on a model the data support it takes seconds,
  and it says when it cannot be trusted. It then runs NUTS (up to 15 free values) or DREAM
  instead and says which.
- **`dream`** where `importance` refuses: badly misfitting files, strongly curved posteriors.
- **`nuts`** is the fallback of `importance` for small models. On 26 free values or more it takes
  hours and is not recommended.

DREAM stays the default until the owner has seen the comparison.

## Importance sampling

Proposal: a multivariate t (5 degrees of freedom) about the fit with its covariance, a wide one
(three times as wide, 1 draw in 10), and one per other multistart solution within 25 of the best
chi-squared, so separate solutions are weighed. While the sample is poor, a component with the
weighted mean and covariance so far is added and does the drawing (weights tempered until enough
points count; shrunk toward the fit's covariance only while under two effective points per value).
Every draw is weighted by the mixture of all components in the shares they drew
(deterministic mixture weights). Weights are Pareto smoothed (Vehtari et al., JMLR 25, 2024).

A result is returned only if Pareto k <= 0.7 and there are at least 100 effective samples.
It stops at 3000 effective samples with k <= 0.5, at `samples` evaluations (10,000) or at 300 s.

**What it cannot see:** a mode that neither the fit nor the multistart found. The same holds for
NUTS. DREAM can hop to one; on the large joint fits it does not converge either.

## NUTS

Multinomial No-U-Turn with dual averaging and a dense metric learnt in warmup from the fit's
covariance; 4 chains, one after another. Limits are handled by reflecting the trajectory
(`transform="reflect"`): on a truncated Gaussian with exact moments, reflection took 1.4 to 3
times fewer gradients per effective sample than a logit transform at a limit, and the same away
from it. Above reduced chi-squared 10, or where a column of the gradient is differenced, DREAM
runs instead.

The chains do not run in threads. At a few hundred points NumPy holds the GIL for nearly all of a
gradient: four threads took 1.3 to 1.5 times the wall time of one, with 2.5 times the processor
time, for identical draws.

## The state of a run (`convergence.state`, DREAM and NUTS)

From split rank-normalised R-hat and bulk and tail effective sample sizes
(`calc/refl_posterior_verdict.py`): `unreliable` above R-hat 1.2, `rough` above 1.05 or under 300 for DREAM (calibrated: see the module), above 1.01 or under 400 for NUTS
effective samples (with the Monte Carlo error of the 95 % ends as a share of the interval width),
else `good`. For `importance`: `unreliable` is Pareto k > 0.7 or under 100 effective samples,
`rough` k > 0.5 or under 400. `converged`, `rhat_threshold` and `flagged` keep their old meaning.

## Why DREAM does not use the fit's per-channel map

The fit's speed-up from `calc/refl_grad_deps.py` is in derivative columns. A DREAM proposal needs
only values, each channel once. A channel could be skipped only if none of the values it depends
on moved: measured over DREAM runs on the 11, 26, 33 and 38 value cases, 0.00 % of channel curves
could have been reused.

## Benchmark

`tools/refl_posterior_bench.py`. One desktop PC (16 cores), one process per run, other work
running at the same time: read the times to about a factor of 1.5.

**DREAM as it was** (before this work; API defaults; each run cut off at the time shown). ESS from
DREAM's coupled chains is optimistic, and where R-hat is far above 1 it means nothing.

| case | free | ms per evaluation | run s | worst R-hat | least bulk ESS | R-hat < 1.01 and 400 ESS |
|---|---|---|---|---|---|---|
| xrr | 6 | 0.12 | 40 | 1.008 | 8520 | at 33 s |
| superlattice | 4 | 3.2 | 90 | 1.033 | 1186 | not reached |
| pnr | 11 | 1.7 | 90 | 1.22 | 368 | not reached |
| real file A | 10 | 2.2 | 90 | 1.32 | 249 | not reached |
| real file B | 14 | 5.4 | 120 | 2.6 | 166 | not reached |
| fields4 | 26 | 14 | 240 | 3.3 | 296 | not reached |
| sf_dom | 33 | 32 | 300 | 6.3 | 369 | not reached |
| fields8 | 38 | 26 | 300 | 6.6 | 424 | not reached |

**Importance sampling** (300 s limit, no fallback) and **NUTS** (300 warmup, 500 draws, 4 chains,
900 s limit).

| case | importance: s | state | ESS | Pareto k | NUTS: s | NUTS result |
|---|---|---|---|---|---|---|
| xrr | 1 | good | 3400 | -0.01 | 15 | converged, ESS 2300 |
| superlattice | 24 | good | 3400 | 0.18 | - | a misfit (chi2 250 per point): DREAM runs |
| pnr | 15 | good | 3500 | 0.25 | 155 | converged, ESS 2700 |
| real file A (misfit) | 35 | rough | 300 | 0.30 | - | DREAM runs |
| real file B (bad misfit) | 51 | refused | 1 | 5.0 | - | DREAM runs |
| fields4 | 165 | good | 3500 | -0.04 | 900 | under 20 draws per chain |
| sf_dom | 300 | refused | 300 | 0.72 | 900 | under 20 draws per chain |
| fields8 | 300 | good | 3000 | 0.07 | 900 | under 20 draws per chain |

In the route importance sampling has half of the 300 s, the other half being the fallback's.

The gradient sampler is **not clearly better** than DREAM: it wins on small and middle models that
fit well and is hopeless on the large joint fits. Importance sampling is clearly better wherever
it accepts its own sample.

One process per NUTS chain was measured at 2.97 times faster on pnr (124 s to 42 s, start-up
included; 1.6 s for an empty pool of 4). Not built: still slower than importance sampling there,
and no help for the large fits.

## Agreement between methods

Largest difference of a 95 % end, in units of that value's posterior standard deviation:

| case | importance against DREAM | DREAM's R-hat | importance against NUTS |
|---|---|---|---|
| xrr | 0.09 | 1.008 | 0.14 |
| superlattice | 0.09 | 1.033 | - |
| pnr | 0.23 | 1.22 | 0.29 |
| fields4 | 0.47 | 3.3 | - |

## Coverage by simulation

`tools/refl_posterior_coverage.py`: truth drawn from the prior, data simulated, fitted and
sampled; how often do the intervals hold the truth (all values pooled).

| sampler, model | data sets | 68 % | 95 % | 95 %, truth near a limit |
|---|---|---|---|---|
| importance, one film (3 values) | 200 | 67.5 | 95.3 | 92.6 |
| importance, magnetic film (4) | 200 | 67.9 | 95.2 | 97.4 |
| NUTS, one film | 200 | 68.3 | 95.3 | 90.7 |
| NUTS, magnetic film | 65 (stopped) | 71.5 | 95.4 | 95.7 |

## Calibration of DREAM's "rough" limit

The fit window's settings (10,000 samples, burn 200, 4 chains per value), 33 runs; each 95 % end
against a 40,000 evaluation importance sample, as a share of the interval's width:

| runs | split R-hat | effective samples | worst end off by |
|---|---|---|---|
| one film, 12 | 1.012 to 1.024 | 440 to 760 | 1.8 to 4.8 % |
| magnetic film, 12 | 1.027 to 1.062 | 200 to 510 | 2.4 to 6.6 % |
| XRR fixture, 3 | 1.094 to 1.107 | 160 to 190 | 6.4 to 7.5 % |
| superlattice, 3 | 1.037 to 1.051 | 280 to 500 | 0.8 to 7.6 % |
| pnr, 3 | 1.31 to 1.38 (unreliable) | 100 to 190 | 5.0 to 9.0 % |

With 1.05 and 300: none of the one-film runs is rough, the XRR runs all are.

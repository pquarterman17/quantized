# Do I need this layer? (`calc/refl_layercheck*.py`, `calc/refl_rank.py`)

Two questions, one machinery. **Check a part**: refit the model without a layer (or a dead layer,
a gradient, the second domain, a data set's own value, a value held at 0), put the two fits side
by side, and say whether the data support the part, are better without it, or cannot tell.
**Rank saved fits** of the same data (not necessarily nested) with the same statistic.

Routes (`routes/reflectivity_layercheck.py`): `POST /api/reflectivity/layercheck/preview` (what
the model without the part is, no fit; a part that cannot be asked about is a 422 with one
sentence), `/layercheck/job` (the check, queued), `/layercheck/rank/job` (the ranking, queued).

## Taking a part out (`calc/refl_remove.py`)

A layer's parameters go, the layers below renumber, and the neighbours meet. Rule: **the interface
that survives is the lower layer's own** (`L{i+1}.roughness`; the engine's roughness of a layer is
the interface above it), so the removed layer's roughness goes with it. Its thickness is not lost:
the refit starts once with it given to the upper neighbour and once to the lower one. Inside a
repeat block the layer goes from every period (the block shrinks, or disappears if it was the only
layer); a second stack that mirrors the first (every `B.L{i}` field tied to `L{i}`) loses it too;
cells in other data sets, graded knots and dead layers of the layer go with it. A tie or an
expression elsewhere that names the layer is **refused in one sentence** (`Refused`), not guessed.

## The refit is fair

A poor refit of the smaller model fakes evidence for the part, and a stuck fit of the fuller model
fakes evidence against it, so both get the same effort: the fringe seed from the present values
(for each start of the smaller model), several starting points of the smaller model, and for the
fuller model also a fit started where it *is* the smaller model's solution (thickness 0, no
dead layer, a held 0). The result says how many fits that was and whether the best converged; an
unconverged smaller fit takes away the claim "supported".

## Quick verdict

Chi-squared, points, free values, reduced chi-squared, AICc and BIC for both. The **error scale**
is judged from the fuller model's reduced chi-squared: 0.8 to 1.25, `dR` as given; 0.33 to 3,
the common scale is integrated out (`-2 ln L = n ln chi2`) and the result says so; beyond that
the check says "cannot judge" (a model or errors that far off make a statement about one part of
it unsafe). A **log weighting has no chi-squared**: only the scale-free form is possible, with the
scatter of log R taken as equal for every point, which counting noise is not; the verdict says it is
approximate. The values that moved to make up for the part are listed in units of their errors in
the fuller fit.

## Thorough verdict: the evidence

`ln Z` under uniform priors between the parameters' limits, in the fit's own normalised
coordinates. Laplace from the exact gradient (`calc/refl_grad`) first; then **adaptive importance
sampling** (a truncated multivariate-t, four rounds, two independent runs; the error bar is the
larger of the weights' and half the runs' difference) with the effective sample size reported;
**nested sampling** (`calc/refl_nested.py`, slice sampling, own code) on request. The nested
sampler is checked against analytic evidences (Gaussians in 1 to 8 dimensions, correlated,
cut by a wall of the box) in `tests/test_refl_nested.py`; the importance sampler against a linear
model with a closed-form evidence and against nested sampling on a reflectivity fit.

Licences: dynesty is MIT; UltraNest is GPL-3.0 (its repository's licence; no GPL runtime
dependency is allowed here); neither is installed, so the repo's own sampler is used.

**The limits.** The evidence depends on them. With the part's limits twice as wide, `ln Z` of the
fuller model falls by `n ln 2` for the `n` free values of the part (exact when the posterior is
well inside the old limits, checked in `tests/test_refl_layercheck.py`); the result reports that
shift and the verdict it would give (`verdict.if_limits_doubled`).

## The verdict

Three states: `supported`, `better_without`, `cannot_tell`; with a strength; never "there is no
layer": a part the data do not need can still be there, and the message says so. For
`better_without` and `cannot_tell` of a layer, the check also says **how thick a layer the data would
still allow** (its thickness held at 2, 4, 8 ... Angstrom and the rest refitted, until chi-squared is
4 worse), and, if a measurement to 1.5 times the Q reached would make it measurable, that.

## Where the cuts come from

`tools/refl_layercheck_study.py` simulates many noisy data sets with and without a layer and
`tools/refl_layercheck_table.py` turns them into error rates; `calc/refl_layercheck_verdict.CUTS`
follows from those tables, not from a textbook scale. See the results below.


## Results of the study (cuts: `calc.refl_layercheck_verdict.CUTS`)

740 + 80 simulated data sets: 90 points, 3 % counting-like noise, 2 % resolution; scenarios
`oxide` (an oxide between Ni and Si, neutrons), `weak` (an interdiffusion layer whose SLD lies
between its neighbours', the weakest contrast a layer can have), `dead` (a magnetic dead layer, PNR),
`superlattice` (an interlayer in a [Ni/Ti] x 8 block), `errors_small` and `errors_large` (the oxide
with dR reported 20 % too small and too large), `graded` (the data have a graded Ni/oxide
interface, the fitted models draw it sharp: a slightly wrong model), `oxide_log` (log weighting).
"truth none" is data made WITHOUT the layer. 20 data sets per row for the quick check (20 per
truth), 5 of them also thorough (importance sampling).

Cuts that follow: **supported** if the statistic (nats) is at least **2** (both checks); **better
without** if it is at most minus **2 per free value the part adds** (quick) or **1.5 per value**
(thorough); **strong** from 6. Pooled over every scenario:

* wrong "supported" (data without the layer): **0 of 160** quick, **0 of 40** thorough, at every cut
  from 1 to 15, in the scenarios with wrong errors and a wrong model as well;
* wrong "better without" (layers of 10 A or more in the data, 420 data sets): **2.4 %** quick at 2
  per value (5.2 % at 1.7, 10 % at 1.0, 0 at 2.5), **0 of 105** thorough at 1.5 per value;
* right "better without" (no layer in the data): **77 %** quick, **25 %** thorough (the evidence
  rewards a part that is not there much less than BIC does: its penalty is the width of the
  part's limits, not `ln n`).

What it cannot do: **a layer of 4 to 10 A in these data gives the same statistic as no layer**
(it is below what the data can see; the 10 A weak-contrast and the 4 A superlattice interlayer
are called "better without" in 30 % and 5 % of the quick checks, "cannot tell" in the rest, and
the quick check of 5 A oxide says "better without" in 70 %). That is why a "better without"
verdict always adds how thick a layer the data would still allow (the thickness held up from its
fit until chi-squared is 4 worse: below the true thickness in 0 of 24 checks of 5, 10 A oxides,
`tools/refl_layercheck_ceiling.py`) and says it is about this measurement, not the sample.
A fit of the fuller model that is stuck (the period of a superlattice) shows as a large negative
statistic for data without the layer (median -27): the answer is still "better without", but
the number is not a Bayes factor then.

Run times on this machine (Windows, one core, numpy): quick check median **1.5 s**, 90th percentile
2.2 s; thorough median **10.8 s**, 90th percentile 17.7 s (PNR and superlattice up to 30 s);
the hints (the layer thickness the data still allow, 6 to 8 more fits) add about 2 s.

| scenario | truth (A) | n quick | supported | without | cannot tell | n thorough | supported | without | cannot tell |
|---|---|---|---|---|---|---|---|---|---|
| dead | none | 20 | 0 % | 80 % | 20 % | 5 | 0 % | 100 % | 0 % |
| dead | 5 | 20 | 85 % | 0 % | 15 % | 5 | 100 % | 0 % | 0 % |
| dead | 10 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| dead | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| errors_large | none | 20 | 0 % | 80 % | 20 % | 5 | 0 % | 0 % | 100 % |
| errors_large | 5 | 20 | 0 % | 80 % | 20 % | 5 | 0 % | 0 % | 100 % |
| errors_large | 10 | 20 | 0 % | 5 % | 95 % | 5 | 0 % | 0 % | 100 % |
| errors_large | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| errors_large | 30 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| errors_small | none | 20 | 0 % | 80 % | 20 % | 5 | 0 % | 0 % | 100 % |
| errors_small | 5 | 20 | 0 % | 75 % | 25 % | 5 | 0 % | 0 % | 100 % |
| errors_small | 10 | 20 | 0 % | 5 % | 95 % | 5 | 0 % | 0 % | 100 % |
| errors_small | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| errors_small | 30 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| graded | none | 20 | 0 % | 30 % | 70 % | 5 | 0 % | 0 % | 100 % |
| graded | 5 | 20 | 30 % | 0 % | 70 % | 5 | 40 % | 0 % | 60 % |
| graded | 10 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| graded | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| graded | 30 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| oxide | none | 20 | 0 % | 80 % | 20 % | 5 | 0 % | 0 % | 100 % |
| oxide | 5 | 20 | 0 % | 70 % | 30 % | 5 | 0 % | 0 % | 100 % |
| oxide | 10 | 20 | 5 % | 5 % | 90 % | 5 | 0 % | 0 % | 100 % |
| oxide | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| oxide | 30 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| oxide_log | none | 20 | 0 % | 75 % | 25 % | 5 | 0 % | 0 % | 100 % |
| oxide_log | 5 | 20 | 0 % | 65 % | 35 % | 5 | 0 % | 0 % | 100 % |
| oxide_log | 10 | 20 | 30 % | 5 % | 65 % | 5 | 20 % | 0 % | 80 % |
| oxide_log | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| oxide_log | 30 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| superlattice | none | 20 | 0 % | 100 % | 0 % | 5 | 0 % | 100 % | 0 % |
| superlattice | 4 | 20 | 15 % | 5 % | 80 % | 5 | 0 % | 0 % | 100 % |
| superlattice | 8 | 20 | 40 % | 0 % | 60 % | 5 | 40 % | 0 % | 60 % |
| superlattice | 15 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| weak | none | 20 | 0 % | 95 % | 5 % | 5 | 0 % | 0 % | 100 % |
| weak | 10 | 20 | 0 % | 30 % | 70 % | 5 | 0 % | 0 % | 100 % |
| weak | 20 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |
| weak | 30 | 20 | 100 % | 0 % | 0 % | 5 | 100 % | 0 % | 0 % |

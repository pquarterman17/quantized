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

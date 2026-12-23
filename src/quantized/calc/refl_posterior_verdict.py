"""How far a sampled posterior can be trusted, for DREAM and the gradient sampler alike.

Pure calc layer. Three states, from split rank-normalised R-hat and the bulk and tail effective
sample sizes (``calc.refl_mcmc_diag``):

* ``unreliable``: the chains disagree (R-hat above 1.2, the limit DREAM has always flagged at, or
  one that could not be computed): the intervals are not an answer;
* ``rough``: R-hat above the sampler's limit or an effective sample size under its floor
  (:data:`LIMITS`): the intervals are usable, their ends are uncertain, and by how much is said
  (the Monte Carlo error of the 95 % ends, as a share of the interval's width);
* ``good``: neither, and nothing is said.

The error of an end is that of a quantile (Vehtari et al., Bayesian Analysis 16, 667 (2021),
section 4.4): the effective sample size ``S`` of the indicator "draw below the end" gives the
central 68 % of the end's probability level, a Beta(S p + 1, S (1 - p) + 1), and the draws'
quantiles at those levels give the spread of the end itself. DREAM's chains propose from each
other, so their effective sizes are on the optimistic side; the error said is a lower guide.

DREAM's limits are not the textbook ones (1.01 and 400), which independent chains like the
gradient sampler's can meet. Calibrated on 30 runs with the fit window's own settings against a
large importance sample: healthy runs sit at split R-hat 1.01 to 1.05 and their 95 % ends are
right to 2 to 5 % of the interval's width, so 1.01 would call every run rough. At 1.05 and 300
effective samples none of 12 one-film runs is rough, and the runs whose ends are off by 7 % are.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.special import betaincinv

from quantized.calc.refl_dream_check import finite
from quantized.calc.refl_mcmc_diag import ess_bulk, ess_mean, ess_tail, split_rhat
from quantized.calc.refl_psis import K_BAD, K_ROUGH

__all__ = ["ESS_ROUGH", "LIMITS", "R_HAT_BAD", "Verdict", "end_errors",
           "untrusted_warning", "verdict",
           "weighted_verdict"]

F64 = NDArray[np.float64]
R_HAT_BAD = 1.2
#: Above this split R-hat, or under this effective sample size, a run is "rough", by sampler.
LIMITS = {"dream": (1.05, 300.0), "nuts": (1.01, 400.0)}
#: The floor of an importance sample (its draws are independent).
ESS_ROUGH = 400.0
#: An importance sample under this is not an answer.
ESS_BAD = 100.0


def end_errors(x: F64) -> F64:
    """``(n_free,)``: the Monte Carlo standard error of the worse of the two 95 % ends of each
    value, as a share of its 95 % interval's width; ``x`` is (chains, draws, n_free)."""
    flat = x.reshape(-1, x.shape[2])
    out = np.zeros(x.shape[2])
    for k in range(x.shape[2]):
        col = flat[:, k]
        ends = np.quantile(col, (0.025, 0.975))
        width = float(ends[1] - ends[0])
        if not width > 0.0:
            out[k] = np.nan
            continue
        worst = 0.0
        for p, end in zip((0.025, 0.975), ends, strict=True):
            size = ess_mean((x[:, :, k : k + 1] <= end).astype(float))[0]
            size = float(size) if np.isfinite(size) else 1.0
            lo, hi = betaincinv(size * p + 1.0, size * (1.0 - p) + 1.0, (0.1587, 0.8413))
            a, b = np.quantile(col, (lo, hi))
            worst = max(worst, 0.5 * float(b - a))
        out[k] = worst / width
    return out


def untrusted_warning(names: list[str]) -> str:
    """The sentence for values only the split R-hat calls untrustworthy."""
    return (f"the chains disagree (split R-hat above {R_HAT_BAD}) for: " + ", ".join(names)
            + ": these intervals are not trustworthy; sample longer or constrain the model")


def weighted_verdict(x: F64, weights: F64, names: list[str], k: float) -> Verdict:
    """The verdict of an importance sample (``calc.refl_posterior_is``): draws ``x``
    (draws, n_free), smoothed ``weights`` summing to 1 and the Pareto shape ``k``. There are no
    chains, so no R-hat; the effective size is Kish's, ``1 / sum(w^2)``, and the tail shape
    stands where the chains' agreement does: above 0.7, or under 100 effective samples, the
    sample is not an answer."""
    n = len(names)
    ess = float(1.0 / np.sum(weights**2)) if np.any(weights > 0) else 0.0
    order = np.argsort(x, axis=0, kind="stable")
    err = np.full(n, np.nan)
    size = max(ess, 1.0)
    for j in range(n):
        col = x[order[:, j], j]
        cum = np.cumsum(weights[order[:, j]]) - 0.5 * weights[order[:, j]]
        ends = np.interp((0.025, 0.975), cum, col)
        width = float(ends[1] - ends[0])
        if width > 0.0:
            worst = 0.0
            for p in (0.025, 0.975):
                lo, hi = betaincinv(size * p + 1.0, size * (1.0 - p) + 1.0, (0.1587, 0.8413))
                a, b = np.interp((lo, hi), cum, col)
                worst = max(worst, 0.5 * float(b - a))
            err[j] = worst / width
    bad = not k <= K_BAD or ess < ESS_BAD
    rough = not bad and (k > K_ROUGH or ess < ESS_ROUGH)
    state = "unreliable" if bad else "rough" if rough else "good"
    worst_all = float(np.nanmax(err)) if np.isfinite(err).any() else float("nan")
    sentence = None
    if rough and np.isfinite(err).any():
        sentence = (f"the sampling is rough: an end of a 95 % interval may be off by about "
                    f"{100.0 * worst_all:.0f} % of the interval's width (Monte Carlo error, worst "
                    f"for {names[int(np.nanargmax(err))]}); for numbers you will quote, ask for "
                    "more samples or use DREAM")
    per_value = {j: {"rhat_split": None, "ess_bulk": finite(ess), "ess_tail": finite(ess),
                     "end_error95": finite(float(err[j]))} for j in range(n)}
    short = list(names) if state != "good" else []
    fields = {
        "state": state,
        "unreliable": list(names) if bad else [],
        "rough": short,
        "advice": sentence,
        "rhat_split_max": None,
        "ess_bulk_min": finite(ess),
        "ess_tail_min": finite(ess),
        "end_error95_max": finite(worst_all),
    }
    return Verdict(state, short, fields, per_value, sentence)


class Verdict:
    """The state of a run and what goes with it, ready for the result."""

    def __init__(self, state: str, rough: list[str], fields: dict[str, Any],
                 per_value: dict[int, dict[str, Any]], sentence: str | None) -> None:
        self.state, self.rough, self.fields = state, rough, fields
        self.per_value, self.sentence = per_value, sentence


def verdict(x: F64, names: list[str], *, bad: list[str] | None = None, method: str = "dream",
            cut: bool = False) -> Verdict:
    """The verdict of chains ``x`` (chains, draws, n_free). ``bad`` are values the sampler has
    already called untrustworthy (DREAM's own R-hat); ``cut`` says the run has another fault
    (stopped early, divergences), so it is at best rough."""
    n = len(names)
    if x.shape[1] < 4:  # a run cut off before there is anything to measure
        rhat = eb = et = err = np.full(n, np.nan)
    else:
        rhat = split_rhat(x)
        eb, et = ess_bulk(x), ess_tail(x)
        err = end_errors(x)
    r_hat_rough, floor = LIMITS[method]
    unreliable = [names[k] for k in range(n)
                  if names[k] in (bad or []) or not rhat[k] <= R_HAT_BAD]
    rough = [names[k] for k in range(n)
             if not (rhat[k] <= r_hat_rough and eb[k] >= floor and et[k] >= floor)]
    state = "unreliable" if unreliable else "rough" if rough or cut else "good"
    worst = float(np.nanmax(err)) if np.isfinite(err).any() else float("nan")
    sentence = None
    if state == "rough" and np.isfinite(err).any():
        where = names[int(np.nanargmax(err))]
        least = float(np.nanmin(np.minimum(eb, et)))
        more = max(floor / max(least, 1.0), 2.0)
        sentence = (f"the sampling is rough: an end of a 95 % interval may be off by about "
                    f"{100.0 * worst:.0f} % of the interval's width (Monte Carlo error, worst for "
                    f"{where}); for numbers you will quote, sample about "
                    f"{min(more, 20.0):.0f} times as long"
                    + (" or use the gradient sampler" if method == "dream" else ""))
    per_value = {k: {"rhat_split": finite(float(rhat[k])), "ess_bulk": finite(float(eb[k])),
                     "ess_tail": finite(float(et[k])), "end_error95": finite(float(err[k]))}
                 for k in range(n)}
    fields = {
        "state": state,
        "unreliable": unreliable,
        "rough": rough if state != "good" else [],
        "advice": sentence,
        "rhat_split_max": finite(float(np.nanmax(rhat))) if np.isfinite(rhat).any() else None,
        "ess_bulk_min": finite(float(np.nanmin(eb))) if np.isfinite(eb).any() else None,
        "ess_tail_min": finite(float(np.nanmin(et))) if np.isfinite(et).any() else None,
        "end_error95_max": finite(worst),
    }
    return Verdict(state, rough, fields, per_value, sentence)

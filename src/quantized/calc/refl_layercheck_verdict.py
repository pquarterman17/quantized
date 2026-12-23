r"""The verdict of a "do I need this?" check: three states, a strength, and what would help.

Pure calc layer. The statistic is the log Bayes factor of the fuller model over the smaller
(positive favours keeping the part): ``delta BIC / 2`` for the quick check, ``ln Z`` difference for
the thorough one. The cuts below were NOT taken from a textbook table (Jeffreys', Kass and
Raftery's): they were set from simulation, many noisy data sets with and without the part, so
that a stated strength carries a measured rate of being wrong
(``docs/refl_layercheck.md``, ``tools/refl_layercheck_study.py``). The states:

* ``supported``: the data support the part (the statistic is above the support cut);
* ``better_without``: the data are better described without it (below minus the without cut);
* ``cannot_tell``: neither. Never "there is no layer": a part the data do not need can be there.
"""

from __future__ import annotations

from typing import Any

__all__ = ["CUTS", "decide"]

#: ``(cut for "supported", cut for "better without")`` in nats, and the cuts between the
#: strengths, per kind of check; measured, see the module doc.
CUTS: dict[str, dict[str, Any]] = {
    "quick": {"support": 3.0, "without": 3.0, "strong": 6.0},
    "thorough": {"support": 3.0, "without": 3.0, "strong": 6.0},
}


def _strength(stat: float, cut: float, strong: float) -> str:
    a = abs(stat)
    return "strong" if a >= strong else ("clear" if a >= cut else "weak")


def decide(stat: float, kind: str, *, judge: bool, refit_ok: bool, what: str,
           reason: str = "", help_text: str = "") -> dict[str, Any]:
    """The verdict for the statistic ``stat`` (nats, positive = the part is supported).

    ``judge`` False (the errors or the model are too far off) and an unconverged smaller fit
    each take away the claims they could fake: a poor refit of the smaller model makes the part
    look needed, so ``supported`` is not said then."""
    cuts = CUTS[kind]
    state, why = "cannot_tell", ""
    if not judge:
        why = reason
    elif stat >= cuts["support"]:
        if refit_ok:
            state = "supported"
        else:
            why = ("the smaller model did not converge, and a poor fit of it would make the "
                   "part look needed; refit it with more starting points before trusting this")
    elif stat <= -cuts["without"]:
        state = "better_without"
    strength = _strength(stat, cuts["support"] if stat >= 0 else cuts["without"], cuts["strong"])
    if state == "supported":
        msg = (f"The data support {what} ({strength}: the fuller model is favoured by "
               f"{stat:.1f} nats).")
    elif state == "better_without":
        msg = (f"The data are better described without {what} ({strength}: the smaller model "
               f"is favoured by {-stat:.1f} nats). That is about this measurement, not about "
               "the sample: a part this data does not need can still be there.")
    else:
        msg = f"The data cannot tell whether {what} is needed (the statistic is {stat:+.1f} nats)."
        if why:
            msg += " " + why
        if help_text:
            msg += " " + help_text
    return {"state": state, "strength": strength if state != "cannot_tell" else None,
            "statistic": stat, "kind": kind, "message": msg, "cuts": dict(cuts)}

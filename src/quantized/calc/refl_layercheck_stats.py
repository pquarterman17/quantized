r"""The numbers of a "do I need this?" check: information criteria, the error-scale problem, the
side-by-side table and the values that moved to make up for the part.

Pure calc layer. The two models are fitted to the SAME data; this module only does arithmetic on
their fits (``calc.refl_layercheck`` fits them).

The error-scale problem. A chi-squared difference means something only if ``dR`` is right. The
reduced chi-squared of the FULLER model says whether it is (it is 1 +- sqrt(2 / (n - k)) when
the errors and the model are right):

* 0.8 to 1.25: the errors are used as given (``form = "given"``, ``-2 ln L = chi2``);
* 0.33 to 3: the errors or the model are off by a factor the data show; the common scale is
  integrated out (``form = "marginal"``, ``-2 ln L = n ln chi2``, equivalent to scaling both
  chi-squareds by the fuller model's reduced one); the verdict says it did;
* beyond that, or with no chi-squared to look at: ``"cannot_judge"`` for a weighted fit. A model
  that far off makes a statement about one part of it unsafe (a missing part elsewhere inflates
  every difference), and errors that wrong make the scale itself a guess.

A log weighting has no chi-squared, only a sum of squared log residuals; with equal scatter in
log R assumed it is the marginal form always, and the verdict says that assumption is made
(counting noise is not equal in log R: the thresholds were measured with it,
``docs/refl_layercheck.md``).
"""

from __future__ import annotations

import math
from typing import Any

__all__ = ["changed_values", "error_scale", "information", "table"]

LOW, HIGH = 0.8, 1.25  # reduced chi-squared taken as "right"
WIDE_LOW, WIDE_HIGH = 0.33, 3.0  # beyond these nothing is judged
JUDGE_RANGE = [WIDE_LOW, WIDE_HIGH]  # sent with the answer: the screen uses the same limit


def error_scale(objective_full: float, n: int, k_full: int, weighting: str) -> dict[str, Any]:
    """Which likelihood form the comparison uses, and why."""
    if weighting != "dr":
        return {"form": "marginal", "reduced": None, "judge": True,
                "note": "log weighting has no chi-squared: the scatter of log R is taken as equal "
                        "for every point, which counting noise is not; read the verdict as "
                        "approximate"}
    red = objective_full / max(n - k_full, 1)
    if LOW <= red <= HIGH:
        return {"form": "given", "reduced": red, "judge": True, "note": "",
                "judge_range": JUDGE_RANGE}
    if WIDE_LOW <= red <= WIDE_HIGH:
        return {"form": "marginal", "reduced": red, "judge": True,
                "judge_range": JUDGE_RANGE,
                "note": f"the fuller model's reduced chi-squared is {red:.2f}, not near 1: the "
                        "errors or the model are off, so the comparison was made with the error "
                        "scale taken from the data, not from dR"}
    return {"form": "marginal", "reduced": red, "judge": False,
            "judge_range": JUDGE_RANGE,
            "note": f"the fuller model's reduced chi-squared is {red:.2f}: dR or the model is "
                    "wrong by too much to say anything about one part of it"}


def _deviance(objective: float, n: int, form: str) -> float:
    if form == "given":
        return objective
    return n * math.log(max(objective, 1e-300))


def information(objective_full: float, k_full: int, objective_red: float, k_red: int, n: int,
                form: str) -> dict[str, Any]:
    """Information criteria of both models in nats-like units (smaller is better) and the
    differences ``reduced - full``: POSITIVE favours the fuller model (the part is supported)."""
    out: dict[str, Any] = {}
    for tag, obj, k in (("full", objective_full, k_full), ("reduced", objective_red, k_red)):
        dev = _deviance(obj, n, form)
        aicc = dev + 2 * k + (2 * k * (k + 1) / (n - k - 1) if n - k - 1 > 0 else math.inf)
        out[tag] = {"deviance": dev, "bic": dev + k * math.log(n), "aicc": aicc}
    out["delta_k"] = k_full - k_red
    out["delta_bic"] = out["reduced"]["bic"] - out["full"]["bic"]
    out["delta_aicc"] = out["reduced"]["aicc"] - out["full"]["aicc"]
    out["delta_deviance"] = out["reduced"]["deviance"] - out["full"]["deviance"]
    out["bic_nats"] = out["delta_bic"] / 2.0  # on the scale of a log Bayes factor
    out["aicc_nats"] = out["delta_aicc"] / 2.0
    return out


def table(full: dict[str, Any], red: dict[str, Any], info: dict[str, Any], n: int,
          weighting: str, evidence: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Rows of the side-by-side table: label, with the part, without it."""
    name = "chi-squared" if weighting == "dr" else "sum of squared log residuals"
    obj_f = full["chi2"] if weighting == "dr" else full["sum_sq_log"]
    obj_r = red["chi2"] if weighting == "dr" else red["sum_sq_log"]
    rows = [
        {"label": name, "with": obj_f, "without": obj_r},
        {"label": "points", "with": n, "without": n},
        {"label": "free values", "with": full["n_free"], "without": red["n_free"]},
        {"label": "reduced " + name, "with": obj_f / max(n - full["n_free"], 1),
         "without": obj_r / max(n - red["n_free"], 1)},
        {"label": "AICc", "with": info["full"]["aicc"], "without": info["reduced"]["aicc"]},
        {"label": "BIC", "with": info["full"]["bic"], "without": info["reduced"]["bic"]},
    ]
    if evidence is not None:
        rows.append({"label": "ln evidence", "with": evidence["with"]["log_z"],
                     "without": evidence["without"]["log_z"]})
    return rows


def changed_values(full: dict[str, Any], red: dict[str, Any], name_map: dict[str, str],
                   top: int = 8) -> list[dict[str, Any]]:
    """The values that moved when the part went, in units of their errors in the FULL fit,
    largest first (those with an error bar in the full fit; a value with none is listed with
    ``units`` None, after them)."""
    by_full = {p["name"]: p for p in full["parameters"]}
    rows = []
    for p in red["parameters"]:
        if not p["vary"]:
            continue
        old = by_full.get(name_map.get(p["name"], p["name"]))
        if old is None or not old["vary"]:
            continue
        shift = float(p["value"]) - float(old["value"])
        err = old.get("stderr")
        units = None if not err else shift / float(err)
        rows.append({"name": old["name"], "now": p["name"], "with": float(old["value"]),
                     "without": float(p["value"]), "units": units})
    rows.sort(key=lambda r: (r["units"] is None, -abs(r["units"] or 0.0)))
    return rows[:top]

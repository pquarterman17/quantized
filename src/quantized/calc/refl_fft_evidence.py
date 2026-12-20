"""The default reflectivity-FFT result: refraction-corrected, cross-checked, with limits.

Runs :func:`refl_fft_core.spectrum_peaks` for the chosen preprocess mode with and
without the refraction correction (both numbers are reported), for every
preprocess mode (their strongest peaks must agree or the disagreement is
reported instead of one number), and for Qc +-10 % (the effect of a wrong Qc).
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc import refl_fft_refraction as refr
from quantized.calc.fft_axis import thickness_limits_nm
from quantized.calc.refl_fft_core import PREPROCESS_MODES, spectrum_peaks
from quantized.calc.refl_fft_film import cut_tops, film_claim
from quantized.calc.refl_fft_finish import finish_peaks

__all__ = ["evidence_result"]

_FloatArray = NDArray[np.float64]
FRINGE_MODES = ("logR", "logRQ4", "RQ4")  # the modes that bring out the fringes
AGREE_RATIO = 1.07  # the modes' strongest peaks agree when within 7 % of each other


def _top_inside(sp: dict[str, Any]) -> float | None:
    """The strongest peak inside the resolvable range, or None."""
    lo, hi = thickness_limits_nm(sp["q_sorted"])
    for t in sp["pk_thick"]:  # strongest first
        if lo <= t <= hi:
            return float(t)
    return None


def evidence_result(
    q: _FloatArray,
    r: _FloatArray,
    *,
    preprocess: str,
    window: str,
    max_thickness_nm: float,
    prominence: float,
    critical_q: float | str | None,
    fft: Callable[..., Any],
    legacy: Callable[..., Any],
) -> dict[str, Any]:
    kw: dict[str, Any] = {
        "window": window,
        "max_thickness_nm": max_thickness_nm,
        "prominence": prominence,
        "matlab": False,
        "fft": fft,
    }
    # --- critical edge: estimated, given, or off -------------------------------------------------
    qc: float | None = None
    if critical_q == "auto":
        qc, found = refr.estimate_critical_q(q, r)
        mode = "auto" if qc is not None else "no_edge"
        note = (
            f"Critical edge estimated from the data: {found}. Correction applied."
            if qc is not None
            else f"No clear critical edge ({found}): not corrected for refraction."
        )
    elif critical_q is None or critical_q == "off":
        mode, note = "off", "Refraction correction is off."
    else:
        qc = float(critical_q)
        if not qc > 0:
            raise ValueError("critical_q must be positive (1/Angstrom), 'auto' or 'off'")
        mode, note = (
            "given",
            f"Critical edge Qc = {qc:.4f} 1/Angstrom as given. Correction applied.",
        )

    def run(
        mode_name: str, qc_val: float | None, qq: _FloatArray = q, r0: _FloatArray = r
    ) -> dict[str, Any]:
        if qc_val is None:
            return spectrum_peaks(qq, r0, preprocess=mode_name, **kw)
        x, rr = refr.apply(qq, r0, qc_val)
        if x.size < 10:
            raise ValueError(
                f"only {x.size} points lie above the critical edge {qc_val:.4f}; too few"
            )
        return spectrum_peaks(x, rr, preprocess=mode_name, **kw)

    plain = run(preprocess, None)
    main = run(preprocess, qc) if qc is not None else plain
    kept_below = int(q.size - refr.keep_mask(q, qc).sum()) if qc is not None else 0

    pk_thick, pk_amps, superlattice, labels, extra = finish_peaks(
        "evidence",
        main["pk_thick"],
        main["pk_amps"],
        main["pk_idx"],
        main["f_search"],
        main["t_search"],
        main["q_sorted"],
        legacy,
    )
    plain_top = _top_inside(plain)
    corrected_top = float(pk_thick[0]) if qc is not None and pk_thick.size else None
    refraction: dict[str, Any] = {
        "mode": mode,
        "critical_q": qc,
        "applied": qc is not None,
        "note": note,
        "uncorrected_top_nm": plain_top,
        "corrected_top_nm": corrected_top,
        "points_below_edge_left_out": kept_below,
    }
    if qc is not None:
        sens = []
        for f in (0.9, 1.1):
            try:
                sens.append(_top_inside(run(preprocess, qc * f)))
            except ValueError:
                sens.append(None)
        refraction["top_nm_at_qc_minus_10pct"], refraction["top_nm_at_qc_plus_10pct"] = sens

    # --- do the preprocess modes agree? ---------------------------------------------
    tops: dict[str, float | None] = {}
    for m in PREPROCESS_MODES:
        try:
            tops[m] = _top_inside(run(m, qc))
        except ValueError:
            tops[m] = None
    # Plain R is dominated by the low-Q decay and differs on almost every film, good ones
    # included: it has no vote, and is mentioned only when it is the mode in use.
    named = {m: v for m in FRINGE_MODES if (v := tops[m]) is not None}
    best: list[str] = []  # the largest group of modes within AGREE_RATIO of each other
    for v0 in named.values():
        group = [m for m, v in named.items() if max(v, v0) / min(v, v0) <= AGREE_RATIO]
        if len(group) > len(best):
            best = group
    spread = ", ".join(
        f"{m} {named[m]:.3g} nm" if m in named else f"{m} none" for m in FRINGE_MODES
    )
    agree = len(best) == len(FRINGE_MODES)
    consensus = float(np.median([named[m] for m in best])) if len(best) >= 2 else None
    if agree:
        note = f"The fringe modes agree on the strongest peak ({spread})."
    elif consensus is not None:
        odd = next(m for m in FRINGE_MODES if m not in best)
        note = (
            f"2 of 3 fringe modes agree ({spread}); {odd} does not. "
            "Check the fringes against the data before relying on the number."
        )
    else:
        note = (
            f"The fringe modes put different peaks first ({spread}): no single thickness is "
            "supported. Pick the mode whose fringes you can see in the data."
        )
    plain_r = tops["R"]
    if (
        preprocess == "R"
        and consensus is not None
        and plain_r is not None
        and max(plain_r, consensus) / min(plain_r, consensus) > AGREE_RATIO
    ):
        note += (
            f" The mode in use, R, puts {plain_r:.3g} nm first: without a log or Q^4 the decay "
            "at low Q outweighs the fringes. Use one of the fringe modes."
        )
    extra["modes"] = {
        "strongest_peak_nm": tops,
        "agree": agree,
        "agreeing": best,
        "consensus_nm": consensus,
        "note": note,
    }
    extra["refraction"] = refraction
    # Is the strongest peak the film, or only a distance between two interfaces?
    cut_peaks = cut_tops(q, r, lambda qq, rr: _top_inside(run(preprocess, qc, qq, rr)))
    film = film_claim(
        _top_inside(main), cut_peaks, str(superlattice["verdict"]), agree, int(pk_thick.size)
    )
    extra["film_thickness"] = film
    if film["claim"] == "interface_distance" and agree:
        extra["modes"]["note"] += (
            " They share one peak; that does not make it the film thickness."
        )
    extra["n_nonpositive_dropped"] = int(main["n_dropped"])
    if main["n_dropped"]:
        extra["warnings"] = [
            f"{main['n_dropped']} point(s) with R <= 0 left out of the log fit "
            "(a clamp would turn each into a spike)."
        ]
    return {
        "pk_thick": pk_thick,
        "pk_amps": pk_amps,
        "superlattice": superlattice,
        "labels": labels,
        "extra": extra,
        "f_search": main["f_search"],
        "t_search": main["t_search"],
    }

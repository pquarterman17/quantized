"""Suggest a transition-temperature method from the shape of the curve, and say why.

Pure calc layer. The suggestion is advice: the user picks the method.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.transition_methods import Analyzer, Point

__all__ = ["suggest_method"]


def suggest_method(an: Analyzer, h_deriv: float) -> tuple[str, str]:
    """(method key, one-sentence reason) from one branch."""
    hc, hs = an.narrowest_window("chi_peak", h_deriv), an.narrowest_window("steepest", h_deriv)
    chi = an.locate("chi_peak", an.m, hc)
    step = an.locate("steepest", an.m, hs)
    if isinstance(chi, Point):
        return "chi_peak", (
            "The moment has a maximum with the curve lower on both sides, the shape of an "
            "antiferromagnet's susceptibility at its Néel temperature."
        )
    if isinstance(step, Point):
        ops, noise = an.operators(hs)
        v = ops.value @ an.m
        edge = max(hs, 3 * an.spacing)
        low = v[ops.grid <= ops.grid[0] + edge * 1.5]
        if (
            step.sign > 0
            and low.size
            and float(np.mean(low)) < -6.0 * float(np.max(noise["value"]))
        ):
            return "sc_step", (
                "M is negative below one steep step and rises through it toward zero: "
                "diamagnetic shielding, as a superconductor shows at Tc."
            )
        if step.sign < 0:
            return "steepest", (
                "M falls through one steep step with rising temperature to a flat or paramagnetic tail: "  # noqa: E501
                "the ordering of a ferromagnet."
            )
        return "steepest", "M rises through one steep step; the steepest slope marks it."
    return "steepest", (
        "No single feature stands out of the noise in this curve, so every method will refuse; "
        "the steepest slope is listed as the default."
    )

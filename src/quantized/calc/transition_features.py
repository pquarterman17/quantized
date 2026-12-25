"""Find the one feature of a smoothed curve that is a transition, or say why there is none.

Pure calc layer. Fail closed: a feature counts only if it is a real local extreme
(a peak of the curve, not a wall at the end of the data), stands out of the noise
of that curve by ``SNR_MIN``, lies clear of the ends of the data, and has no rival of
comparable size. A smooth paramagnet, whose steepest slope is always at the lowest
temperature, and a feature within the noise therefore give no number.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray
from scipy.signal import find_peaks, peak_widths

__all__ = ["Pick", "SECOND_RATIO", "SNR_MIN", "pick_feature", "refine_near"]

#: A feature must rise out of the noise of its curve by this many sigma (prominence / sigma).
SNR_MIN = 9.0
#: A second significant feature at least this fraction of the first makes the answer ambiguous.
SECOND_RATIO = 0.5


@dataclass
class Pick:
    ok: bool
    code: str  # "ok" | "none" | "edge" | "two"
    reason: str = ""
    t: float = float("nan")
    sign: int = 0
    fwhm: float = float("nan")
    snr: float = 0.0
    index: int = -1
    rivals: list[tuple[float, float]] = field(default_factory=list)  # (T, relative size)


def _parabola(grid: NDArray[np.float64], c: NDArray[np.float64], i: int) -> float:
    if i <= 0 or i >= c.size - 1:
        return float(grid[i])
    a, b, d = c[i - 1], c[i], c[i + 1]
    den = a - 2 * b + d
    if den == 0 or not np.isfinite(den):
        return float(grid[i])
    shift = 0.5 * (a - d) / den
    return float(grid[i] + np.clip(shift, -1, 1) * (grid[1] - grid[0]))


def refine_near(
    grid: NDArray[np.float64], curve: NDArray[np.float64], sign: int, t0: float, half: float
) -> float:
    """Position of the extreme of ``sign * curve`` within ``t0 +- half`` (NaN if the window is empty)."""  # noqa: E501
    sel = np.flatnonzero((grid >= t0 - half) & (grid <= t0 + half))
    if sel.size == 0:
        return float("nan")
    c = sign * curve
    i = int(sel[np.argmax(c[sel])])
    return _parabola(grid, c, i)


def pick_feature(
    grid: NDArray[np.float64],
    curve: NDArray[np.float64],
    sigma: NDArray[np.float64],
    signs: tuple[int, ...],
    margin: float,
    *,
    what: str = "steepest change",
) -> Pick:
    """The dominant interior extreme of ``curve`` (maxima for sign +1, minima for -1)."""
    lo, hi = float(grid[0]) + margin, float(grid[-1]) - margin
    inside = (grid >= lo) & (grid <= hi)
    if inside.sum() < 5:
        return Pick(
            False,
            "edge",
            "The smoothing window is as wide as the temperature range, so no transition can be placed inside it.",  # noqa: E501
        )
    g = grid[inside]
    step = float(grid[1] - grid[0])
    cands: list[dict[str, float]] = []
    wall = 0.0
    for sign in signs:
        c = (sign * curve)[inside]
        sg = sigma[inside]
        pk, props = find_peaks(c, prominence=0)
        widths = (
            peak_widths(
                c,
                pk,
                rel_height=0.5,
                prominence_data=(props["prominences"], props["left_bases"], props["right_bases"]),
            )[0]
            if pk.size
            else []
        )
        for k, i in enumerate(pk):
            prom = props["prominences"][k]
            # a bump on the shoulder of a deep step is not a feature of its own: it must also stand
            # out of the curve's typical level, not only out of its neighbouring valley
            score = min(float(prom), max(float(c[i] - np.median(c)), 0.0))
            cands.append(
                {
                    "i": float(i),
                    "sign": float(sign),
                    "prom": score,
                    "height": max(float(c[i] - np.median(c)), 0.0),
                    "dip": float(prom),
                    "snr": score / max(float(sg[i]), 1e-300),
                    "t": _parabola(g, c, int(i)),
                    "fwhm": float(widths[k]) * step,
                }
            )
        # the zone within one window of an end: a steep wall there is not a transition inside the data  # noqa: E501
        ce = (sign * curve)[~inside]
        se = np.maximum(sigma[~inside], 1e-300)
        wall = max(wall, float(np.max((ce - np.median(c)) / se)) if ce.size else 0.0)
    sig = [c for c in cands if c["snr"] >= SNR_MIN]
    inner = sig
    if not inner:
        if sig or wall >= SNR_MIN:
            return Pick(
                False,
                "edge",
                f"The {what} is at the end of the temperature range, so the data may not reach the transition. "  # noqa: E501
                "A steady rise toward the lowest temperature is a paramagnetic tail, not a transition.",  # noqa: E501
            )
        return Pick(
            False,
            "none",
            f"No {what} stands out of the noise anywhere in the range, so there is no transition to report.",  # noqa: E501
        )
    inner.sort(key=lambda c: -c["prom"])
    top = inner[0]
    rivals = [c for c in sig if c is not top and c["prom"] >= SECOND_RATIO * top["prom"]]

    def twin(c: dict[str, float]) -> bool:
        """A second peak of nearly the same size close by: its own prominence is only the dip
        between the two, so it was passed over and either one was reported at random. Two
        peaks closer than the smoothing window are one feature: the window leaves ripple."""
        dip_noise = float(sg[int(c["i"])])
        return (
            c["sign"] == top["sign"]
            and abs(c["t"] - top["t"]) > margin
            and c["height"] >= SECOND_RATIO * top["height"]
            and c["dip"] >= SNR_MIN * dip_noise
        )

    rivals += [c for c in cands if c is not top and c not in rivals and twin(c)]
    if rivals:
        near = [(c["t"], c["height"] / top["height"]) for c in rivals]
        opposite = any(c["sign"] != top["sign"] for c in rivals)
        hint = (
            " Features of opposite sign this close in size are a peak, not a step: use the peak of the susceptibility."  # noqa: E501
            if opposite
            else ""
        )
        where = ", ".join(f"{t:.4g} K" for t, _ in [(top["t"], 1.0), *near])
        return Pick(
            False,
            "two",
            f"Two features of similar size ({where}), so no single transition is reported.{hint}",
            t=top["t"],
            rivals=near,
        )
    return Pick(
        True,
        "ok",
        t=top["t"],
        sign=int(top["sign"]),
        fwhm=top["fwhm"],
        snr=top["snr"],
        index=int(top["i"]),
    )

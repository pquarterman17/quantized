"""Dead and hot detector channels of a strip map, told apart from the ridge.

In a snapshot map the specular ridge falls on the SAME channels at every angle, so "stands above its
neighbours" does not make a channel hot: a bright narrow ridge does that too. What separates them is
the reflected intensity. The counts a channel holds over its neighbours are ``c_j D_i + h_j``, where
``D_i`` is the DETECTED ridge rate of angle ``i`` (before the attenuation factor), ``c_j`` the
channel's share of the ridge and ``h_j`` what the channel adds on its own. The ridge is all
``c_j D``: it falls with the intensity. A hot channel is the part ``h_j`` that does not.

``c_j`` is read in the brightest third of the angles and removed from the middle and faintest
thirds. A channel is hot when what is left is significant, is more than the ridge puts there even
from its peak a few channels away (the ridge's shape changes where the curve is steep, and a bent
sample moves it), and is the same rate in both thirds. A channel that leaves something but fails
those tests cannot be told apart: it is KEPT and reported. A dead channel is zero while its
neighbours on both sides are not.
Pure numpy.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

__all__ = ["find_bad_channels"]

#: Fewest angles for either test.
MIN_STRIPS = 20
#: Neighbouring "hot" channels in the ridge region from this many on are a signal, not bad pixels.
MAX_RUN = 3


def _med(v: np.ndarray, var: np.ndarray) -> tuple[float, float]:
    """Median and its error (the larger of the counting and the observed scatter)."""
    m = float(np.median(v))
    spread = 1.4826 * float(np.median(np.abs(v - m)))
    spread = max(spread, math.sqrt(float(np.median(var))))
    return m, 1.25 * spread / math.sqrt(v.size)


def find_bad_channels(
    strips: list[Any], *, reach: float = 0.3
) -> tuple[list[tuple[int, str]], list[int]]:
    """``(bad, unsure)``: ``[(index, "dead" | "hot")]`` and the channels kept because they cannot be
    told apart from the ridge. Only for strips that are the detector's own channels in order.

    ``reach`` is how far (deg of 2theta) from 2 x omega the ridge may lie. ``ValueError`` if the hot
    test picks a whole block of channels there: the peak must never remove itself."""
    if len({s.counts.size for s in strips}) != 1 or len(strips) < MIN_STRIPS:
        return [], []
    n = np.array([s.counts for s in strips], dtype=float)
    time = np.array([s.time for s in strips])[:, None]
    rate = n / time  # detected counts per second: what a hot channel adds to
    var = (n + 1.0) / time**2
    delta = np.median([s.delta for s in strips], axis=0)
    region = np.abs(delta) <= reach
    if region.sum() < 3:
        region = np.ones(delta.size, bool)
    base = np.nanmedian(rate, axis=1)[:, None]
    above = np.nan_to_num(np.maximum(rate - base, 0.0))
    n_ch = n.shape[1]
    dead: list[int] = []
    hot_found: list[int] = []
    # One hot channel at a time, the clearest first: a hot channel left in the ridge's total would
    # pose as ridge intensity and make its neighbours look hot.
    while True:
        total = np.sum(above[:, region], axis=1)
        found: list[tuple[float, int]] = []
        unsure = []
        for j in range(n_ch):
            if j in dead or j in hot_found:
                continue
            col = n[:, j]
            sides = [
                np.fmax.reduce(n[:, part], axis=1)
                for part in (slice(max(j - 2, 0), j), slice(j + 1, j + 3))
                if n[:, part].shape[1]
            ]
            expect = np.min(sides, axis=0)
            busy = np.isfinite(col) & (expect >= 10.0)
            if busy.sum() >= 10 and float(np.mean(col[busy] == 0)) >= 0.98:
                dead.append(j)
                continue
            idx = [i for i in range(j - 3, j + 4) if i != j and 0 <= i < n_ch]
            excess = rate[:, j] - np.nanmedian(rate[:, idx], axis=1)
            flux = total - (above[:, j] if region[j] else 0.0)  # ridge rate without this channel
            ok = np.isfinite(excess) & np.isfinite(flux)
            if ok.sum() < MIN_STRIPS:
                continue
            order = np.nonzero(ok)[0][np.argsort(flux[ok], kind="stable")]
            faint, mid, bright = np.array_split(order, 3)
            ev = var[:, j] + np.nanmean(var[:, idx], axis=1) * 1.6 / len(idx)
            f_b = float(np.median(flux[bright]))
            e_b, s_b = _med(excess[bright], ev[bright])
            if not f_b > 0:
                continue
            # The most the ridge puts in this channel or one close by when bright: a bent sample
            # moves the ridge onto its neighbours at other angles.
            own_b = float(np.max(np.median(above[bright][:, max(j - 3, 0) : j + 4], axis=0)))
            left: list[tuple[float, float, float]] = []  # (h, its error, the ridge's part)
            for third in (faint, mid):
                r = min(max(float(np.median(flux[third])) / f_b, 0.0), 1.0)
                e, s = _med(excess[third], ev[third])
                if r > 0.5:
                    break
                h = (e - r * e_b) / (1.0 - r)
                left.append((h, math.hypot(s, r * s_b) / (1.0 - r), r * max(own_b - h, 0.0)))
            if not left:
                continue
            h_f, s_f, ridge_f = left[0]
            if not h_f > 5.0 * s_f:
                continue
            same = len(left) > 1 and abs(left[1][0] - h_f) <= max(0.6 * h_f, 2.0 * s_f)
            if len(left) > 1 and left[1][1] > h_f:  # the middle cannot say: the ridge must be small
                same = left[1][2] < h_f
            if h_f > ridge_f and same:
                found.append((h_f / s_f, j))
            elif same and h_f > 0.1 * ridge_f and region[j]:
                unsure.append(j)
        if not found:
            break
        worst = max(found)[1]
        hot_found.append(worst)
        above[:, worst] = 0.0
        if len(hot_found) > max(MAX_RUN, 0.05 * n_ch):
            raise ValueError(
                "too many channels look hot for this to be a detector fault, so the channels "
                "cannot be judged"
            )
    bad = sorted([(j, "dead") for j in dead] + [(j, "hot") for j in hot_found])
    hot = [j for j, kind in bad if kind == "hot" and region[j]]
    run = 1
    for a, b in zip(hot, hot[1:], strict=False):
        run = run + 1 if b == a + 1 else 1
        if run >= MAX_RUN:
            raise ValueError(
                f"the hot-channel test picked {MAX_RUN} or more neighbouring channels where the "
                f"ridge lies (channels {hot[0] + 1} to {hot[-1] + 1}); that looks like signal, so "
                "the channels cannot be judged"
            )
    return bad, unsure

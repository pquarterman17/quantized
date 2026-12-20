"""Powder-XRD peak search: detection plus the screens an XRD pattern needs.

Pure calc layer. ``find_xrd_peaks`` is ``find_peaks_robust`` in its XRD mode
(strict prominence, count-noise thresholds, neighbours resolved at the pattern's
own resolution) followed by four steps, each of which can only remove or add a
candidate with a stated reason:

1. ``screen_broad`` -- candidates far wider than the pattern's typical peak
   are background (the low-angle hump), not reflections;
2. ``screen_pedestal`` -- noise spikes riding on that hump are background too;
3. ``screen_ka2`` -- when the source's K-alpha1 / K-alpha2 lines are known, a
   candidate that is a taller peak's K-alpha2 copy is not a reflection;
4. ``add_residual_peaks`` -- a weak peak on the flank of a strong one has no
   valley of its own; it is found in the residual of a joint cluster fit, and its finds
   go through the same satellite check as step 3.

The removed candidates are returned too (``rejected``), each with its reason, so
nothing leaves the list silently.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.ndimage import median_filter

from .ascending_x import ascending_x
from .peak_ka2 import Ka2Spec, screen_ka2
from .peak_ka2_measure import measure_ka2
from .peak_noise import COUNT_FLOOR_REL, estimate_noise, poisson_noise_scale
from .peak_rescue import rescue_broad
from .peak_residual import add_residual_peaks
from .peak_resolution import screen_narrow
from .peak_satellites import satellite_veto, screen_satellites
from .peak_screen import screen_broad, screen_pedestal
from .peak_xrd_drops import report_dropped
from .peaks import find_peaks_robust
from .xray_sources import satellite_lines

__all__ = ["find_xrd_peaks"]

_MIN_SMOOTH_PTS = 4
_SIGNAL_SMOOTH = 9  # samples: the short window the count noise follows the signal over
#: The relative prominence floor (2 % of the tallest peak) is capped at this many local
#: sigma, and the "samples above half maximum" rule is waived for a candidate whose
#: half height is this many sigma up (see ``find_peaks_robust``). 8 sigma: a noise
#: maximum is a ~1e-15 event, so nothing real is traded for the weak-peak recall.
_FLOOR_SIGMA = 8.0
#: The narrowest FWHM kept is this many scan steps (below that it is a spike).
_MIN_WIDTH_STEPS = 2.0
_LEVEL_WIDTHS = 40  # the reference level is a running median this many peak widths wide


def _signal_sigma(y: NDArray[np.float64], smooth_pts: int) -> NDArray[np.float64]:
    """Per-sample noise sigma for count data, following the SIGNAL (a strong
    peak's top is noisier than the baseline): global sigma x
    ``max(1, sqrt(yhat / ref))`` with ``ref`` the running-median level."""
    g = estimate_noise(y, COUNT_FLOOR_REL)
    size = min(_LEVEL_WIDTHS * smooth_pts | 1, y.size | 1)
    ref = float(np.median(median_filter(np.maximum(y, 0.0), size=size, mode="nearest")))
    if not ref > 0:
        return np.full_like(y, g)
    pad = _SIGNAL_SMOOTH // 2
    yhat = np.convolve(np.pad(np.maximum(y, 0.0), pad, mode="edge"),
                       np.ones(_SIGNAL_SMOOTH) / _SIGNAL_SMOOTH, mode="valid")
    return np.asarray(g * np.maximum(1.0, np.sqrt(yhat / ref)), dtype=float)


def _l1(spec: Ka2Spec | None) -> float | None:
    return None if spec is None else spec.l1


@ascending_x()
def find_xrd_peaks(
    x: ArrayLike,
    y: ArrayLike,
    *,
    ka2: Ka2Spec | None = None,
    wavelength: float | None = None,
    info: dict[str, Any] | None = None,
    **find_kwargs: Any,
) -> tuple[list[dict[str, Any]], NDArray[np.float64], list[dict[str, Any]]]:
    """Find reflections in a powder pattern. Returns ``(peaks, background,
    rejected)``.

    ``ka2`` (both source lines known) enables the K-alpha2 screen and puts the
    K-alpha2 copies into the residual model -- but only when the DATA carry a
    K-alpha2 (``measure_ka2``): a monochromated pattern has none, and the lines
    are then not used. ``wavelength`` (K-alpha1, Angstrom; defaults to ``ka2.l1``)
    enables the satellite screen (K-beta, tungsten L, lambda/2 copies of a strong
    parent). ``info``, when given, receives ``{"ka2": {"present", "ratio", "n"}}``.
    ``find_kwargs`` go to
    ``find_peaks_robust`` (``snr_threshold``, ``max_peaks``, ``bg_method`` ...)
    over the XRD-mode defaults. ``rejected`` entries carry ``center``,
    ``fwhm``, ``height``, ``kind`` (``"broad"`` | ``"pedestal"`` | ``"ka2"`` | ``"satellite"`` |
    ``"narrow"`` | ``"dropped"``)
    and ``reason``.
    """
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    ka2_in = ka2
    dx = float(np.median(np.abs(np.diff(xv)))) if xv.size > 1 else 1.0
    opts: dict[str, Any] = {
        "strict_prominence": True, "resolve_neighbours": True, "noise_model": "measured",
        "noise_prominence_floor": _FLOOR_SIGMA, "waive_count_snr": _FLOOR_SIGMA,
        # the width floor follows the scan step: a fixed 0.01 deg rejects a 0.008 deg line
        # measured at 0.0004 deg steps, while a spike is below ~2 steps at any step
        "min_width_deg": min(0.01, _MIN_WIDTH_STEPS * dx),
    }
    opts.update(find_kwargs)
    dropped: list[dict[str, Any]] = []
    peaks, bg = find_peaks_robust(xv, yv, dropped=dropped, **opts)
    if not peaks:
        return peaks, bg, report_dropped(dropped, [], [])
    peaks, rejected = screen_broad(peaks)
    smooth = max(_MIN_SMOOTH_PTS, round(float(opts.get("min_width_deg", 0.01)) / dx))
    if peaks and bool(np.all(np.diff(xv) > 0)):
        # judged against the noise of the BASELINE: a candidate's own counts are not its noise
        base_sigma = estimate_noise(yv, COUNT_FLOOR_REL) * poisson_noise_scale(
            yv, _LEVEL_WIDTHS * smooth
        )
        peaks, humps = screen_pedestal(xv, yv - bg, base_sigma, peaks, smooth)
        rejected += humps
    if ka2 is not None and peaks:
        m = measure_ka2(xv, yv, peaks, ka2)
        if info is not None:
            info["ka2"] = {"present": m.present, "ratio": m.ratio, "n": m.n}
        if m.present is False:
            ka2 = None  # the data have no K-alpha2: nothing to screen, nothing to fit tied
    if ka2 is not None:
        peaks, copies = screen_ka2(peaks, ka2, dx)
        rejected += copies
    l1 = wavelength if wavelength is not None else _l1(ka2_in)
    if l1 is not None and peaks:
        peaks, sats = screen_satellites(peaks, satellite_lines(l1), l1, dx)
        rejected += sats
    peaks, too_narrow = screen_narrow(peaks)
    rejected += too_narrow
    if peaks and bool(np.all(np.diff(xv) > 0)):
        peaks = add_residual_peaks(
            xv, yv, bg, peaks, spec=ka2, sigma=_signal_sigma(yv, smooth), smooth_pts=smooth,
            veto=satellite_veto(satellite_lines(l1), l1, dx) if l1 is not None else None,
            rejected=rejected,
        )
    if peaks or dropped:
        base = estimate_noise(yv, COUNT_FLOOR_REL) * poisson_noise_scale(yv, _LEVEL_WIDTHS * smooth)
        extra, bumps = rescue_broad(xv, yv - bg, base, dropped, peaks)
        for e in extra:
            e["bg"] = float(np.interp(e["center"], xv, bg))
        peaks = sorted([*peaks, *extra], key=lambda p: p["center"])
        rejected += bumps
    rejected += report_dropped(
        dropped, peaks, rejected, ka2=ka2, dx=dx, wavelength=l1,
        lines=satellite_lines(l1) if l1 is not None else [], profile=(xv, yv - bg),
    )
    rejected.sort(key=lambda r: r["center"])
    return peaks, bg, rejected

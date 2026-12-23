"""Read a low-angle detector map into one strip per sample angle.

A strip detector records, at every sample angle omega, a line of 2theta
channels: the specular ridge sits where 2theta = 2 omega (plus an offset) and
the diffuse scattering lies on both sides. This module turns the scattered
map columns ``[2Theta, Omega, Intensity]`` (``io/xrdml``: mesh, snapshot and
coupled layouts) into ``Strip`` records and recovers the RAW detected counts,
which the Poisson errors need: the importer stored ``counts x attenuation /
count time`` (cps) or ``counts x attenuation``.

It refuses, in one plain sentence, a map that is not a low-angle strip map.
Pure numpy.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct

F = NDArray[np.float64]

__all__ = ["F", "Strip", "StripSet", "read_strips"]

#: Highest sample angle (deg) a reflectivity map reaches; above it the map is wide-angle.
MAX_OMEGA_DEG = 15.0
#: Fewest channels a strip needs to hold a ridge and two side windows.
MIN_CHANNELS = 12
MIN_ANGLES = 5


@dataclass
class Strip:
    """One sample angle: the channels of one detector line."""

    omega: float  # deg (mean when the map is coupled)
    two_theta: F  # channel centres, deg, ascending
    counts: F  # raw detected counts per channel (NaN = no data)
    atten: F  # attenuation factor per channel (counts x atten = true)
    time: float  # count time per channel, s
    row: int  # index of the frame in the map (first for a coupled bin)
    index: NDArray[np.intp]  # position of each channel in the map's rows
    width: F = field(default_factory=lambda: np.empty(0))  # channel widths, deg
    omega_pt: F | None = None  # the sample angle of every point (a coupled map); None = ``omega``

    @property
    def delta(self) -> F:
        """2theta - 2 omega of every channel (deg)."""
        om = self.omega if self.omega_pt is None else self.omega_pt
        return np.asarray(self.two_theta - 2.0 * om, dtype=float)


@dataclass
class StripSet:
    strips: list[Strip]
    wavelength: float | None
    kind: str
    notes: list[str]
    intensity_unit: str
    bad_channels: list[tuple[int, str]] = field(
        default_factory=list
    )  # (channel number, "dead" | "hot")


def _widths(x: F) -> F:
    """Channel widths from the mid-points between neighbours (handles uneven spacing)."""
    if x.size < 2:
        return np.ones_like(x)
    mid = 0.5 * (x[1:] + x[:-1])
    edges = np.concatenate([[x[0] - (mid[0] - x[0])], mid, [x[-1] + (x[-1] - mid[-1])]])
    return np.asarray(np.diff(edges), dtype=float)


def _raw_counts(intensity: F, unit: str, time: float, atten: F, notes: list[str]) -> F:
    """Detected counts from the stored value; refuses values that are not whole counts."""
    if unit == "cps":
        if not (math.isfinite(time) and time > 0):
            raise ValueError("the count time is not in the file, so counting errors cannot be made")
        raw = intensity * time / atten
    else:
        raw = intensity / atten
        if not (math.isfinite(time) and time > 0):
            notes.append("The count time is not in the file; rates are per count time of 1 s.")
    ok = np.isfinite(raw)
    if ok.any():
        frac = np.abs(raw[ok] - np.round(raw[ok]))
        if float(np.mean(frac > 2e-3)) > 0.01:
            raise ValueError(
                "the intensities are not whole counts (they look normalised or smoothed), "
                "so counting errors cannot be made"
            )
    if ok.any() and float(np.min(raw[ok])) < -1e-6:
        raise ValueError("the map has negative counts, so it is not raw detector data")
    return np.asarray(np.where(ok, np.maximum(np.round(raw), 0.0), np.nan), dtype=float)


def _frame_rows(ds: DataStruct, n_frames: int, n_pix: int) -> list[NDArray[np.intp]]:
    idx = np.arange(n_frames * n_pix, dtype=np.intp).reshape(n_frames, n_pix)
    return [idx[k] for k in range(n_frames)]


def _coupled_bins(omega: F, rows: list[NDArray[np.intp]]) -> list[NDArray[np.intp]]:
    """Group the points of a coupled map by sample angle (bin = the median step)."""
    steps = [float(np.median(np.abs(np.diff(omega[r])))) for r in rows if r.size > 1]
    step = float(np.median(steps)) if steps else 0.0
    if not step > 0:
        raise ValueError("the sample angle does not change along the scans of this map")
    allrows = np.concatenate(rows)
    key = np.round((omega[allrows] - float(np.min(omega[allrows]))) / step).astype(np.int64)
    order = np.argsort(key, kind="stable")
    allrows, key = allrows[order], key[order]
    cuts = np.nonzero(np.diff(key))[0] + 1
    return [np.asarray(g, dtype=np.intp) for g in np.split(allrows, cuts)]


def find_bad_channels(strips: list[Strip]) -> list[tuple[int, str]]:
    """Channels that are dead or hot in nearly every angle (same position in every strip).

    Each channel is compared with the median of its six neighbours in the same strip, in counts:
    ``z = (n - neighbours) / sqrt(n + neighbours + 1)``. Hot: z above 4 in at least half of the
    FAINTEST third of the strips (the ridge sits on the same channels in every strip of a snapshot
    map, so in bright strips it looks like a hot channel; where the ridge is gone, a hot one is
    still there). Dead: no count in 98 % of the strips where the neighbours hold 10 or more, and
    such
    strips are at least 20. Only for maps whose strips are the detector's own channels in order."""
    if len({s.counts.size for s in strips}) != 1 or len(strips) < 20:
        return []
    n = np.array([s.counts for s in strips])
    total = np.nansum(n, axis=1)
    faint = total <= np.percentile(total, 100.0 / 3.0)
    out: list[tuple[int, str]] = []
    k = 3
    for j in range(n.shape[1]):
        idx = [i for i in range(j - k, j + k + 1) if i != j and 0 <= i < n.shape[1]]
        nb = np.nanmedian(n[:, idx], axis=1)
        col = n[:, j]
        ok = np.isfinite(col) & np.isfinite(nb)
        if ok.sum() < 20:
            continue
        zf = (col[ok & faint] - nb[ok & faint]) / np.sqrt(col[ok & faint] + nb[ok & faint] + 1.0)
        if zf.size >= 20 and float(np.mean(zf > 4.0)) >= 0.5:
            out.append((j, "hot"))
            continue
        busy = ok & (nb >= 10.0)
        if busy.sum() >= 20 and float(np.mean(col[busy] == 0)) >= 0.98:
            out.append((j, "dead"))
    return out


def read_strips(ds: DataStruct, *, wavelength: float | None = None) -> StripSet:
    """The strips of a map; ``ValueError`` (one sentence) when it is not a strip map."""
    md = ds.metadata
    labels = list(ds.labels)
    if "2Theta" not in labels or "Omega" not in labels or "Intensity" not in labels:
        raise ValueError("this is not a 2theta-omega detector map")
    kind = str(md.get("mesh_kind") or "")
    if kind not in ("mesh", "snapshot", "coupled"):
        raise ValueError(f"this is a {kind or 'non-map'} data set, not a 2theta-omega detector map")
    shape = md.get("map_shape")
    if not shape or len(shape) != 2:
        raise ValueError(
            "the map has no regular frames (the channel count changes), so it cannot be read"
        )
    n_frames, n_pix = int(shape[0]), int(shape[1])
    vals = np.asarray(ds.values, dtype=float)
    if vals.shape[0] != n_frames * n_pix:
        raise ValueError("the map shape in the file does not match its number of points")
    tt = vals[:, labels.index("2Theta")]
    om = vals[:, labels.index("Omega")]
    inten = vals[:, labels.index("Intensity")]
    unit = str(ds.units[labels.index("Intensity")])
    if n_pix < MIN_CHANNELS:
        raise ValueError(
            f"each angle has only {n_pix} channels; a ridge and its background need at "
            f"least {MIN_CHANNELS}"
        )
    if n_frames < MIN_ANGLES:
        raise ValueError(f"the map has only {n_frames} sample angles")
    top = float(np.nanmax(om))
    if top > MAX_OMEGA_DEG:
        raise ValueError(
            f"this map reaches a sample angle of {top:.1f} deg: it is a wide-angle map, "
            f"not a low-angle reflectivity map (up to {MAX_OMEGA_DEG:g} deg)"
        )
    lam = wavelength if wavelength is not None else md.get("wavelength_a")
    lam_f = float(lam) if lam is not None and float(lam) > 0 else None
    time = float(md.get("counting_time") or float("nan"))
    att_all = md.get("attenuation_factors")
    atten_all = np.ones(vals.shape[0]) if att_all is None else np.asarray(att_all, dtype=float)
    if atten_all.size != vals.shape[0] or not np.all(atten_all > 0):
        raise ValueError("the attenuation factors in the file do not match the map")
    notes: list[str] = []
    raw = _raw_counts(inten, unit, time, atten_all, notes)
    rows = _frame_rows(ds, n_frames, n_pix)
    groups = _coupled_bins(om, rows) if kind == "coupled" else rows
    t_eff = time if math.isfinite(time) and time > 0 else 1.0
    strips: list[Strip] = []
    for g in groups:
        coupled = kind == "coupled"
        key = (
            tt[g] - 2.0 * om[g] if coupled else tt[g]
        )  # a coupled bin is ordered by its own 2theta - 2 omega
        order = np.argsort(key, kind="stable")
        g = g[order]
        x = tt[g]
        if x.size < MIN_CHANNELS:
            continue  # too few points at this angle (an edge bin of a coupled map)
        strips.append(
            Strip(
                omega=float(np.mean(om[g])),
                two_theta=x,
                counts=raw[g],
                atten=atten_all[g],
                time=t_eff,
                row=int(g[0] // n_pix),
                index=g,
                width=_widths(x - 2.0 * om[g] if coupled else x),
                omega_pt=om[g].copy() if coupled else None,
            )
        )
    strips.sort(key=lambda s: s.omega)
    if len(strips) < MIN_ANGLES:
        raise ValueError("fewer than five sample angles have a usable strip")
    mid = float(np.median([s.omega for s in strips]))
    if not mid > 0:
        raise ValueError("the sample angles of this map are not positive grazing angles")
    # The ridge must lie inside the strips for a low-angle specular map: 2 omega within the window.
    inside = float(
        np.mean(
            [
                float(s.two_theta[0]) - 1.0 <= 2 * s.omega <= float(s.two_theta[-1]) + 1.0
                for s in strips
            ]
        )
    )
    if inside < 0.5:
        raise ValueError(
            "the 2theta window does not follow 2 x omega, so there is no specular ridge in "
            "the strips"
        )
    bad: list[tuple[int, str]] = []
    if kind != "coupled":
        bad = find_bad_channels(strips)
        for j, _ in bad:
            for s in strips:
                s.counts[j] = np.nan
        if bad:
            notes.append(
                f"{len(bad)} dead or hot channels were left out of every angle "
                f"(channel numbers {', '.join(str(j + 1) + ' ' + w for j, w in bad[:8])})."
            )
    return StripSet(strips, lam_f, kind, notes, unit, bad)

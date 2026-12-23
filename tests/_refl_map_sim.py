# ruff: noqa: E501  (the XRDML writer keeps each element on one line)
"""Simulated low-angle detector maps, written as XRDML and read back through the real importer.

The truth is known and the generator shares NO shape assumption with the extraction code: the ridge
is built from an angular density on a fine grid (Gaussian, top-hat, or an asymmetric skewed beam
with a Lorentzian tail), the diffuse background has a Yoneda wing, a longitudinal profile, a slope
and a drift, and the detector has dead and hot channels, uneven channel positions, an
attenuator that changes with the rate and, optionally, a dead time. The sample can be bent (the ridge offset and its
width change with angle). Layouts: ``snapshot`` (window moves with omega), ``mesh`` (one shared
2theta vector) and ``coupled`` (2theta-omega scans at stepped offsets). Schemas: ``2`` (raw
``counts`` with ``beamAttenuationFactors``) and ``1`` (``intensities``).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
from scipy import stats

from quantized.calc.footprint_beam import beam_fraction
from quantized.calc.reflectivity import parratt_refl

LAM = 1.540598
PITCH = 0.0131  # deg per channel (55 um at 240 mm)
N_CH = 255
ATT_STEPS = (1.0, 10.0, 100.0, 1000.0, 1e4, 1e5)


@dataclass
class Truth:
    thickness: float = 350.0
    sld: float = 38e-6
    roughness: float = 6.0
    theta_offset: float = 0.015
    sigma_beam: float = 0.03 / math.sqrt(12.0)
    i0: float = 3.0e6
    beam_width: float = 0.1
    sample_length: float = 10.0
    extra: dict[str, float] = field(default_factory=dict)

    film: np.ndarray | None = None  # rows [thickness, sld, -isld, roughness]; None = one film

    def layers(self) -> np.ndarray:
        if self.film is not None:
            return self.film
        return np.array(
            [
                [0, 0, 0, 0],
                [self.thickness, self.sld, -1.0e-6, self.roughness],
                [0, 20.1e-6, -0.45e-6, 3.0],
            ],
            dtype=float,
        )


def _refl(q: np.ndarray, truth: Truth) -> np.ndarray:
    return np.asarray(parratt_refl(q, truth.layers()), dtype=float)


def beam_pdf(eps: np.ndarray, kind: str, sigma: float) -> np.ndarray:
    """Angular density of the incident beam (per degree), unit area."""
    if kind == "gauss":
        p = stats.norm.pdf(eps, 0.0, sigma)
    elif kind == "tophat":
        w = sigma * math.sqrt(12.0)
        p = (np.abs(eps) <= 0.5 * w) / w
    elif kind == "asym":  # skewed core plus a Lorentzian tail (a mirror's wings)
        p = 0.94 * stats.skewnorm.pdf(
            eps, 4.0, -sigma * 0.8, sigma * 1.3
        ) + 0.06 * stats.cauchy.pdf(eps, 0.0, 0.03)
    else:
        raise ValueError(kind)
    return np.asarray(p / np.trapezoid(p, eps), dtype=float)


def _att_for(rate_max: float) -> float:
    for step in ATT_STEPS:
        if rate_max / step <= 5e4:
            return step
    return ATT_STEPS[-1]


def _ridge_rates(
    w: float,
    theta_off: float,
    sigma: float,
    t: Truth,
    kind: str,
    pos_edges: np.ndarray,
    ridge: bool,
    step: float = 0.0004,
    reach: float = 0.5,
) -> np.ndarray:
    """True ridge rate (cps) in each channel [edges[i], edges[i+1]) of absolute 2theta."""
    eps = np.arange(-reach, reach + 1e-9, step)
    p = beam_pdf(eps, kind, sigma) * step
    alpha = w + theta_off - eps
    good = alpha > 0
    q = 4 * math.pi * np.sin(np.radians(np.where(good, alpha, 1e-3))) / LAM
    fp = np.asarray(
        beam_fraction(
            np.where(good, alpha, 1e-3), beam_width=t.beam_width, sample_length=t.sample_length
        )
    )
    rate = t.i0 * p * _refl(q, t) * fp * good * (1.0 if ridge else 0.0)
    pos = 2 * w + 2 * theta_off - eps
    k = np.searchsorted(pos_edges, pos) - 1
    out = np.zeros(pos_edges.size - 1)
    ok = (k >= 0) & (k < out.size)
    np.add.at(out, k[ok], rate[ok])
    return out


def _background(
    x: np.ndarray, w: float, d: np.ndarray, t: Truth, o: dict[str, Any], frac: float
) -> np.ndarray:
    thc = math.degrees(LAM * math.sqrt(20.1e-6 / math.pi))
    fw = float(
        beam_fraction(
            np.array([w + t.theta_offset]), beam_width=t.beam_width, sample_length=t.sample_length
        )[0]
    )
    yon = 1.0 + o["yoneda"] * np.exp(-0.5 * ((x - w - thc) / 0.04) ** 2)
    diff = t.i0 * fw * o["diffuse"] * yon / (1.0 + (d / 0.4) ** 2)
    diff = diff * (1.0 + o["drift"] * frac) * (1.0 + o["slope"] * d)
    return np.asarray(diff + o["dark"], dtype=float)


def _direct(x: np.ndarray, w: float, t: Truth, width: float) -> np.ndarray:
    fw = float(
        beam_fraction(
            np.array([w + t.theta_offset]), beam_width=t.beam_width, sample_length=t.sample_length
        )[0]
    )
    if fw >= 1.0:
        return np.zeros(x.size)
    core = stats.norm.pdf(x, 0.0, 0.012) * width
    tail = 3e-5 * width * (0.05 / math.pi) / (0.05**2 + x**2)
    return np.asarray(t.i0 * (1 - fw) * (core + tail), dtype=float)


DEFAULTS: dict[str, Any] = dict(
    time=2.0,
    diffuse=3e-8,
    dark=0.05,
    yoneda=3.0,
    drift=0.0,
    slope=0.0,
    direct_beam=True,
    beam="gauss",
    jitter=0.0,
    uneven=0.0,
    attenuate=True,
    centre_shift=0.0,
    ridge=True,
    layout="snapshot",
    schema=2,
    slits=True,
    dead=(),
    hot=(),
    hot_rate=300.0,
    bend=0.0,
    widen=0.0,
    dead_time=0.0,
    omega=None,
    n_ch=N_CH,
)


def simulate(path: Path, seed: int, truth: Truth | None = None, **kw: Any) -> Truth:
    """Write a map to ``path`` and return the truth used."""
    o = {**DEFAULTS, **kw}
    unknown = set(kw) - set(DEFAULTS)
    if unknown:
        raise TypeError(f"unknown simulator options {sorted(unknown)}")
    t = truth or Truth()
    rng = np.random.default_rng(seed)
    om = np.arange(0.05, 3.0, 0.01) if o["omega"] is None else np.asarray(o["omega"], dtype=float)
    if o["layout"] == "coupled":
        scans = _coupled(om, t, o, rng)
    else:
        scans = _strips(om, t, o, rng)
    _write(path, scans, o, t)
    return t


def _frame_params(w: float, t: Truth, o: dict[str, Any]) -> tuple[float, float]:
    """The sample's angle offset and the beam's spread at sample angle ``w`` (a bent sample)."""
    return t.theta_offset + o["bend"] * (w - 1.5), t.sigma_beam * (1.0 + o["widen"] * w)


def _observe(
    rate: np.ndarray, a: np.ndarray, time: float, o: dict[str, Any], rng: np.random.Generator
) -> np.ndarray:
    seen = (
        rate / (1.0 + rate / a * o["dead_time"]) if o["dead_time"] else rate
    )  # non-paralysable loss
    return rng.poisson(seen * time / a).astype(float)


def _strips(
    om: np.ndarray, t: Truth, o: dict[str, Any], rng: np.random.Generator
) -> list[dict[str, Any]]:
    mesh = o["layout"] == "mesh"
    n_ch = o["n_ch"]
    base = (np.arange(n_ch) - (n_ch - 1) / 2) * PITCH
    wob = rng.uniform(-o["uneven"], o["uneven"], n_ch) * PITCH if o["uneven"] else np.zeros(n_ch)
    out = []
    for i, w in enumerate(om):
        if mesh:
            x = np.arange(0.0, 2 * om.max() + 0.7, PITCH)
            x = x + (
                rng.uniform(-o["uneven"], o["uneven"], x.size) * PITCH
                if (o["uneven"] and i == 0)
                else 0
            )
            if i:
                x = out[0]["x"]
        else:
            cen = (
                2 * w
                + (rng.uniform(-o["jitter"], o["jitter"]) if o["jitter"] else 0.0)
                + o["centre_shift"]
            )
            x = cen + base + wob
        edges = np.concatenate(
            [[x[0] - 0.5 * (x[1] - x[0])], 0.5 * (x[1:] + x[:-1]), [x[-1] + 0.5 * (x[-1] - x[-2])]]
        )
        off, sig = _frame_params(float(w), t, o)
        rate = _ridge_rates(float(w), off, sig, t, o["beam"], edges, o["ridge"])
        d = x - 2 * w - 2 * off
        width = np.diff(edges)
        rate = rate + _background(x, float(w), d, t, o, i / max(om.size - 1, 1)) * width / PITCH
        if o["direct_beam"]:
            rate = rate + _direct(x, float(w), t, PITCH) * width / PITCH
        if o["hot"]:
            rate[list(o["hot"])] = o["hot_rate"]
        a = np.full(x.size, _att_for(float(rate.max())) if o["attenuate"] else 1.0)
        n = _observe(rate, a, o["time"], o, rng)
        if o["dead"]:
            n[list(o["dead"])] = 0.0
        out.append({"x": x, "omega": float(w), "n": n, "a": a})
    return out


def _coupled(
    om: np.ndarray, t: Truth, o: dict[str, Any], rng: np.random.Generator
) -> list[dict[str, Any]]:
    tt = np.arange(0.1, 2 * float(om.max()), 0.01 if om.size < 120 else 0.02)
    dks = np.arange(-0.40, 0.40 + 1e-9, PITCH)
    rates = np.zeros((dks.size, tt.size))
    for k, dk in enumerate(dks):
        w = (tt - dk) / 2.0
        for j, wj in enumerate(w):
            off, sig = _frame_params(float(wj), t, o)
            e = np.array([2 * wj + dk - PITCH / 2, 2 * wj + dk + PITCH / 2])
            rates[k, j] = float(
                _ridge_rates(float(wj), off, sig, t, o["beam"], e, o["ridge"], 0.002, 0.2)[0]
            )
            rates[k, j] += _background(
                np.array([2 * wj + dk]), float(wj), np.array([dk - 2 * off]), t, o, k / 60.0
            )[0]
    # the attenuator follows the sample angle (the same for every scan at that angle)
    att = np.array(
        [_att_for(float(rates[:, j].max())) if o["attenuate"] else 1.0 for j in range(tt.size)]
    )
    scans = []
    for k, dk in enumerate(dks):
        w = (tt - dk) / 2.0
        scans.append(
            {
                "x": tt,
                "omega": (float(w[0]), float(w[-1])),
                "n": _observe(rates[k], att, o["time"], o, rng),
                "a": att,
            }
        )
    return scans


def _write(path: Path, scans: list[dict[str, Any]], o: dict[str, Any], t: Truth) -> None:
    schema = int(o["schema"])
    slit = (
        (
            '<divergenceSlit id="1" name="Fixed slit 1/32" xsi:type="fixedDivergenceSlitType"><distanceToSample unit="mm">140.00'
            '</distanceToSample><height unit="mm">0.0524</height></divergenceSlit>'
        )
        if o["slits"]
        else ""
    )
    head = f"""<?xml version="1.0" encoding="UTF-8"?>
<xrdMeasurements xmlns="http://www.xrdml.com/XRDMeasurement/{"2.1" if schema == 2 else "1.3"}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" status="Completed">
<xrdMeasurement measurementType="Area measurement" status="Completed" sampleMode="Reflection">
<usedWavelength intended="K-Alpha 1"><kAlpha1 unit="Angstrom">{LAM}</kAlpha1></usedWavelength>
<incidentBeamPath><radius unit="mm">240.00</radius>{slit}</incidentBeamPath>
<diffractedBeamPath><radius unit="mm">240.00</radius>
<detector id="7" name="PIXcel3D 2x2 detector" xsi:type="areaDetectorType"><phd><lowerLevel unit="%">25.0</lowerLevel><upperLevel unit="%">70.0</upperLevel></phd><mode>Scanning line</mode><activeChannelsEquatorial>{scans[0]["x"].size}</activeChannelsEquatorial><pitch unit="mm">0.0550</pitch></detector>
</diffractedBeamPath>
"""
    parts = [head]
    tag = "counts" if schema == 2 else "intensities"
    for s in scans:
        om = s["omega"]
        axis = (
            f"<commonPosition>{om:.6f}</commonPosition>"
            if not isinstance(om, tuple)
            else f"<startPosition>{om[0]:.6f}</startPosition><endPosition>{om[1]:.6f}</endPosition>"
        )
        att = ""
        if schema == 2:
            att = f"<beamAttenuationFactors>{' '.join(f'{v:g}' for v in s['a'])}</beamAttenuationFactors>"
        vals = (
            s["n"] if schema == 2 else s["n"]
        )  # schema 1 stores counts (the importer's convention)
        parts.append(
            f'<scan appendNumber="0" mode="Continuous" scanAxis="Gonio" status="Completed"><dataPoints>'
            f'<positions axis="2Theta" unit="deg"><listPositions>{" ".join(f"{v:.6f}" for v in s["x"])}</listPositions></positions>'
            f'<positions axis="Omega" unit="deg">{axis}</positions>'
            f'<commonCountingTime unit="seconds">{o["time"]}</commonCountingTime>'
            f'<{tag} unit="counts">{" ".join(str(int(v)) for v in vals)}</{tag}>{att}'
            f"</dataPoints></scan>\n"
        )
    parts.append("</xrdMeasurement></xrdMeasurements>\n")
    path.write_text("".join(parts), encoding="utf-8")

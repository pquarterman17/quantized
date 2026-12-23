"""Recovery of a known film from simulated strip maps, against two simpler ways to read the same
detector: the central channel alone, and the central channel less a separate offset scan.

``run_seed`` simulates one map (``_refl_map_sim``), reads it through the importer, extracts the
curve, FITS it with the reflectivity fit and returns the fitted values, their errors, the
reduced chi-squared and, for the strip curve, the z-scores of every point against the true model.
"""

from __future__ import annotations

import math
import tempfile
from pathlib import Path
from typing import Any

import numpy as np

from _refl_map_sim import LAM, Truth, simulate
from quantized.calc.footprint_beam import beam_fraction
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from quantized.calc.refl_map_extract import MapOptions, extract_reflectivity
from quantized.calc.refl_map_strips import read_strips
from quantized.io.xrdml import import_xrdml

FREE = ("L1.thickness", "L1.sld", "L1.roughness", "theta_offset")


def _params(t: Truth, start: dict[str, float] | None, scale_free: bool) -> list[dict[str, Any]]:
    v = {
        "L1.thickness": t.thickness,
        "L1.sld": t.sld,
        "L1.roughness": t.roughness,
        "theta_offset": t.theta_offset,
    }
    if start:
        v.update(start)
    box = {
        "L1.thickness": (0.6 * t.thickness, 1.4 * t.thickness),
        "L1.sld": (0.6 * t.sld, 1.4 * t.sld),
        "L1.roughness": (1.0, 15.0),
        "theta_offset": (-0.1, 0.1),
    }
    p: list[dict[str, Any]] = [
        {"name": n, "value": v[n], "vary": True, "min": box[n][0], "max": box[n][1]} for n in FREE
    ]
    p += [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.isld", "value": 1.0e-6},
        {"name": "L2.sld", "value": 20.1e-6},
        {"name": "L2.isld", "value": 0.45e-6},
        {"name": "L2.roughness", "value": 3.0},
        {"name": "scale", "value": 1.0, "vary": scale_free, "min": 0.05, "max": 2.0},
        {"name": "background", "value": 0.0},
    ]
    return p


def _channel(q: Any, r: Any, dr: Any, dq: Any) -> dict[str, Any]:
    ch: dict[str, Any] = {
        "q": list(map(float, q)),
        "r": list(map(float, r)),
        "dr": list(map(float, dr)),
        "wavelength": LAM,
        "label": "curve",
    }
    if dq is not None:
        ch["dq"] = list(map(float, dq))
    return ch


def fit_curve(
    t: Truth, q: Any, r: Any, dr: Any, dq: Any, start: dict[str, float], scale_free: bool = False
) -> dict[str, Any]:
    ok = np.isfinite(r) & np.isfinite(dr) & (np.asarray(dr) > 0)
    qs, rs, ds_ = np.asarray(q)[ok], np.asarray(r)[ok], np.asarray(dr)[ok]
    dqs = None if dq is None else np.asarray(dq)[ok]
    res = fit_reflectivity(
        _params(t, start, scale_free), [_channel(qs, rs, ds_, dqs)], max_nfev=300
    )
    vals = {p["name"]: (p["value"], p["stderr"]) for p in res["parameters"]}
    return {"values": vals, "chi2r": res["reduced_chi2"], "n": int(ok.sum())}


def _truth_model(t: Truth, q: Any, dq: Any) -> np.ndarray:
    params = _params(t, None, False)
    ev = evaluate_reflectivity(
        [{**p, "vary": False} for p in params], [_channel(q, np.ones(len(q)), np.ones(len(q)), dq)]
    )
    return np.asarray(ev["curves"][0]["model"], dtype=float)


def _central(
    ds: Any, t: Truth, off: float, bg_ds: Any | None, bg_off: float
) -> tuple[np.ndarray, ...]:
    """The channel nearest the ridge, less (optionally) one channel of a separate offset scan."""
    ss, sb = read_strips(ds), (read_strips(bg_ds) if bg_ds is not None else None)
    th, r, dr = [], [], []
    for k, s in enumerate(ss.strips):
        j = int(np.argmin(np.abs(s.delta - off)))
        sc = s.atten[j] / s.time
        n, var = s.counts[j], sc**2 * max(s.counts[j], 1.0)
        rate = sc * n
        if sb is not None:
            b = sb.strips[k]
            jb = int(np.argmin(np.abs(b.delta - off - bg_off)))
            rate -= b.atten[jb] / b.time * b.counts[jb]
            var += (b.atten[jb] / b.time) ** 2 * max(b.counts[jb], 1.0)
        th.append(s.omega)
        r.append(rate)
        dr.append(math.sqrt(var))
    th_a = np.array(th)
    fp = np.asarray(beam_fraction(th_a, beam_width=t.beam_width, sample_length=t.sample_length))
    q = 4 * math.pi * np.sin(np.radians(th_a)) / LAM
    return q, np.array(r) / fp / t.i0, np.array(dr) / fp / t.i0


def run_seed(
    seed: int,
    *,
    with_naive: bool = True,
    scale_free: bool = False,
    opt: dict[str, Any] | None = None,
    **sim: Any,
) -> dict[str, Any]:
    t = Truth()
    rng = np.random.default_rng(10_000 + seed)
    start = {
        "L1.thickness": t.thickness * (1 + rng.uniform(-0.05, 0.05)),
        "L1.sld": t.sld * (1 + rng.uniform(-0.05, 0.05)),
        "L1.roughness": t.roughness * (1 + rng.uniform(-0.2, 0.2)),
        "theta_offset": 0.0,
    }
    out: dict[str, Any] = {"seed": seed}
    with tempfile.TemporaryDirectory() as d:
        simulate(Path(d) / "a.xrdml", seed, t, **sim)
        ds = import_xrdml(Path(d) / "a.xrdml")
        if with_naive:
            simulate(Path(d) / "b.xrdml", seed + 7777, t, ridge=False, **sim)
            bg = import_xrdml(Path(d) / "b.xrdml")
    cur, det = extract_reflectivity(
        ds,
        MapOptions(
            **{
                "incident_rate": t.i0,
                "footprint": True,
                "beam_width": t.beam_width,
                "sample_length": t.sample_length,
                **(opt or {}),
            }
        ),
    )
    q, v = np.asarray(cur.time), np.asarray(cur.values)
    inc = [a for a in det["angles"] if a["included"]]
    full = np.array(
        ["footprint_varies" not in a["flags"] for a in inc]
    )  # fit where the beam is fully on
    q, v = q[full], v[full]
    out["ridge"] = det["ridge"]
    out["verdict"] = det["checks"]["verdict"]
    out["failed_checks"] = [c["id"] for c in det["checks"]["checks"] if c["status"] != "ok"]
    out["strip"] = fit_curve(t, q, v[:, 0], v[:, 1], v[:, 2], start, scale_free)
    model = _truth_model(t, q, v[:, 2])
    z = (v[:, 0] - model) / v[:, 1]
    out["z"] = z[np.isfinite(z)]
    out["n_points"] = det["n_points"]
    if with_naive:
        off = det["ridge"]["offset_deg"]
        for name, b in (("central", None), ("central_minus_scan", bg)):
            qn, rn, dn = _central(ds, t, off, b, 0.2)
            keep = qn >= q.min()
            qn, rn, dn = qn[keep], rn[keep], dn[keep]
            out[name] = fit_curve(t, qn, rn, dn, None, start, True)
    return out

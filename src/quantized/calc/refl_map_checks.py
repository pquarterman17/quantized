"""Plain checks a user can judge on their own data, as structured fields.

Every check has an ``id``, a ``status`` ("ok", "warn" or "fail"), a short ``title``, a one-sentence
``detail`` that names the number behind the verdict, and ``value`` (the number or a small record).
``verdict`` is the worst status. A "fail" means: do not use the curve as it stands (the band
does not follow the ridge, most angles are missing, ...); the curve is still returned so it can
be looked at.

Checks: the ridge is found at every angle that has a signal; the ridge offset is constant with the
sample angle; the ridge width is constant; the curve does not change when the band is 0.7 and 1.5
times as wide; the left and right background agree; the count rate; the dead and hot channels, the
direct beam and the way the resolution was found. Pure numpy.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.calc.refl_map_resolution import beam_skew
from quantized.calc.refl_map_ridge import Ridge

__all__ = ["band_scale_check", "build_checks"]

_RANK = {"ok": 0, "warn": 1, "fail": 2}
CLEAR_SNR = 5.0


#: Skewness of the beam profile past which the offset error is not trusted (a Gaussian: < 0.15).
LOPSIDED = 0.2


def _c(cid: str, status: str, title: str, detail: str, value: Any = None) -> dict[str, Any]:
    return {"id": cid, "status": status, "title": title, "detail": detail, "value": value}


def band_scale_check(recs: dict[float, list[dict[str, Any]]]) -> dict[str, Any]:
    """Compare the curve cut with a band 0.7x and 1.5x as wide against the used band (key 1.0)."""
    base = {r["row"]: r for r in recs[1.0] if r["reason"] is None and r["snr"] >= CLEAR_SNR}
    out: dict[str, Any] = {}
    for scale in (0.7, 1.5):
        other = {r["row"]: r for r in recs[scale] if r["reason"] is None}
        rel, nested = [], []
        strong = 0
        for row, b in base.items():
            o = other.get(row)
            if o is None or not b["net"] > 0:
                continue
            rel.append(o["net"] / b["net"] - 1.0)
            big, small = (o, b) if scale > 1 else (b, o)
            dv = abs(big["err"] ** 2 - small["err"] ** 2)
            # a change under half a percent of the net never counts, however small its error
            nested.append(abs(o["net"] - b["net"]) / math.sqrt(dv + (0.005 * b["net"]) ** 2))
            # An angle where the WIDER band finds more than 5 % (and more than noise) extra: the
            # band used misses signal there. A narrower band is expected to lose some.
            if scale > 1 and abs(rel[-1]) > 0.05 and nested[-1] > 3.0:
                strong += 1
                if "band_sensitive" not in b["flags"]:
                    b["flags"].append("band_sensitive")
        out[str(scale)] = {
            "n": len(rel),
            "median_change": float(np.median(rel)) if rel else float("nan"),
            "fraction_beyond_3_sigma": float(np.mean(np.array(nested) > 3.0))
            if nested
            else float("nan"),
            "n_lost": len(base) - len(rel),
            "fraction_band_sensitive": strong / len(rel) if rel else 0.0,
        }
    return out


def build_checks(
    ridge: Ridge,
    recs: list[dict[str, Any]],
    *,
    half: float,
    pixel: float,
    band_scale: dict[str, Any],
    layout: str,
    unsure_channels: list[int],
    resolution_range: tuple[float, float],
    resolution_source: str,
    sigma_theta: float | None,
    n_angles: int,
    bad_channels: list[tuple[int, str]],
    direct: dict[str, float] | None,
    intensity_tag: str,
    dead_time: float | None,
    follow_trend: bool,
    max_rate: float,
) -> dict[str, Any]:
    used = [r for r in recs if r["reason"] is None]
    clear = [r for r in used if r["snr"] >= CLEAR_SNR]
    checks: list[dict[str, Any]] = []

    # 1. the ridge is where the band is, at every angle that has a signal
    lost = len(recs) - len(used)
    off_c = [r for r in clear if "centre_rel" in r and abs(r["centre_rel"]) > 0.5 * half]
    last = max((r["omega"] for r in clear), default=float("nan"))
    st = "ok"
    if off_c or lost > 0.1 * len(recs):
        st = "warn"
    if len(off_c) > 0.1 * max(len(clear), 1) or lost > 0.4 * len(recs):
        st = "fail"
    checks.append(
        _c(
            "ridge_everywhere",
            st,
            "Ridge found at every angle",
            f"{len(clear)} of {len(recs)} angles show a clear ridge (up to a sample angle "
            f"of {last:.2f} deg); "
            f"{len(off_c)} of them have it away from the band centre; {lost} angles were left out.",
            {
                "clear": len(clear),
                "off_centre": len(off_c),
                "left_out": lost,
                "last_clear_omega": last,
            },
        )
    )

    # 2. offset constant with angle
    slope, se, _, _ = ridge.trend
    span = (max(r["omega"] for r in clear) - min(r["omega"] for r in clear)) if clear else 0.0
    walk = abs(slope) * span
    st = "ok"
    if walk > 0.5 * pixel and abs(slope) > 3.0 * se:
        st = "warn"
    if walk > 0.5 * half and abs(slope) > 3.0 * se and not follow_trend:
        st = "fail"
    checks.append(
        _c(
            "offset_constant",
            st,
            "Ridge offset constant",
            f"The ridge moves {slope * span * 1000:+.1f} mdeg of 2theta over {span:.2f} deg "
            "of sample angle "
            f"(a channel is {pixel * 1000:.1f} mdeg, the band half width {half * 1000:.1f} mdeg)"
            + ("; the band follows it." if follow_trend and st != "ok" else "."),
            {"slope": slope, "slope_err": se, "change_over_range_deg": slope * span},
        )
    )

    walking = checks[-1]["status"]

    # 3. ridge width constant
    rel, rel_err = ridge.sigma_trend
    change = abs(rel) * span
    st = "ok" if change < 0.3 or abs(rel) < 3.0 * rel_err else ("warn" if change < 1.0 else "fail")
    checks.append(
        _c(
            "width_constant",
            st,
            "Ridge width constant",
            f"The ridge width changes by {rel * span * 100:+.0f} % over the measured range "
            "(a bent or tilted "
            "sample widens it; the resolution is then not one number).",
            {"relative_change_over_range": rel * span},
        )
    )

    # The found angle offset rests on a symmetric beam and on one offset for every angle. Where
    # either fails, its error does not cover the miss, and the reader has to be told so.
    skew = beam_skew(*ridge.beam[:2]) if ridge.beam is not None else 0.0
    why = [
        text
        for wrong, text in (
            (abs(skew) > LOPSIDED, "the beam profile is not symmetric"),
            (
                st != "ok" or walking != "ok" or ridge.spread > 0.1 * pixel,
                "the ridge changes with sample angle (a bent sample)",
            ),
        )
        if wrong
    ]
    if why and ridge.offset_err > 0:
        checks.append(
            _c(
                "angle_offset",
                "warn",
                "Angle offset",
                f"The angle offset may be off by more than its stated error: {' and '.join(why)}.",
                {"skew": skew, "lopsided": abs(skew) > LOPSIDED, "bent": why[-1].endswith(")")},
            )
        )

    # 4. band wide enough
    worst = 0.0
    for v in band_scale.values():
        if v["n"] and math.isfinite(v["median_change"]):
            worst = max(worst, abs(v["median_change"]))
    frac = max((v["fraction_beyond_3_sigma"] for v in band_scale.values() if v["n"]), default=0.0)
    sens = max((v["fraction_band_sensitive"] for v in band_scale.values()), default=0.0)
    st = "ok" if worst < 0.02 and frac < 0.05 and sens < 0.02 else "warn"
    if worst >= 0.1 or sens > 0.1:
        st = "fail"
    checks.append(
        _c(
            "band_wide_enough",
            st,
            "Band wide enough",
            "With a band 0.7 and 1.5 times as wide the curve changes by "
            f"{band_scale['0.7']['median_change'] * 100:+.1f} % "
            f"and {band_scale['1.5']['median_change'] * 100:+.1f} % (median over angles "
            f"with a clear ridge); at {sens * 100:.0f} % of them by more than 5 %.",
            band_scale,
        )
    )

    # 5. left and right background agree
    z = np.array([r["side_z"] for r in used if "side_z" in r])
    bad = float(np.mean(np.abs(z) > 3.0)) if z.size else 0.0
    ratio = (
        float(
            np.median(
                [
                    r["density_left"] / r["density_right"]
                    for r in used
                    if r.get("density_right", 0.0) > 0 and "density_left" in r
                ]
            )
        )
        if z.size
        else float("nan")
    )
    st = "ok" if bad < 0.2 else ("warn" if bad < 0.6 else "fail")
    checks.append(
        _c(
            "background_sides_agree",
            st,
            "Left and right background agree",
            f"At {bad * 100:.0f} % of the angles the two sides differ by more than 3 sigma "
            "(left over right: "
            f"{ratio:.2f}); a straight line across the band is only right where they change "
            "smoothly.",
            {"fraction_different": bad, "median_left_over_right": ratio},
        )
    )

    # 6. count rate
    n_att = None
    st = "ok"
    msg = f"The strongest channel counts {max_rate:.3g} per second."
    if dead_time is None and max_rate * 1e-6 > 0.05:
        st = "warn"
        msg += (
            " A dead time of one microsecond would already lose 5 % there; no dead-time "
            "correction was made."
        )
    if dead_time is not None and max_rate * dead_time > 0.1:
        st = "warn"
        msg += (
            f" With the dead time given the correction reaches "
            f"{max_rate * dead_time / (1 - max_rate * dead_time) * 100:.0f} %."
        )
    if intensity_tag == "intensities":
        st = "warn" if st == "ok" else st
        msg += (
            " The file stores intensities, not counts: an attenuator correction, if "
            "any, is already in them."
        )
    checks.append(
        _c(
            "count_rate",
            st,
            "Count rate",
            msg,
            {"max_channel_rate": max_rate, "attenuator_in_file": n_att},
        )
    )

    # 7. channels and direct beam
    # A missing channel's share of the ridge is a guess at the ridge shape; in a snapshot map
    # the same guess is made at every angle, so a large share shifts the whole curve and the offset.
    filled = [r for r in used if "channel_filled" in r["flags"]]
    share = float(np.median([r["missing_share"] for r in filled])) if filled else 0.0
    st = "ok" if not bad_channels and not filled and not unsure_channels else "warn"
    msg = f"{len(bad_channels)} dead or hot channels were left out."
    if unsure_channels:
        msg += (
            f" Channel(s) {', '.join(str(j + 1) for j in unsure_channels[:8])} may be hot but "
            "cannot be told apart from the ridge; they were kept."
        )
    if filled:
        msg += (
            f" At {len(filled)} angles one sat inside the band; its share of the ridge "
            f"(about {share * 100:.0f} %) was taken from the ridge's average shape."
        )
    if share > 0.02:
        st = "fail"
        msg += (
            " That guess cannot be checked: the level of R, the fitted SLD and the angle offset "
            "can be wrong, by more than half when the channel is at the ridge centre."
        )
    checks.append(
        _c(
            "channels",
            st,
            "Dead and hot channels",
            msg,
            {
                "channels": [{"channel": j + 1, "kind": k} for j, k in bad_channels],
                "filled_angles": len(filled),
                "missing_share": share,
                "unsure": [j + 1 for j in unsure_channels],
            },
        )
    )
    checks.append(
        _c(
            "direct_beam",
            "ok",
            "Direct beam",
            "A direct-beam or spill spike was found and masked."
            if direct
            else "No direct-beam spike was found in the strips.",
            direct,
        )
    )

    # 8. resolution
    lo, hi = resolution_range
    spread = (
        (hi - lo) / (2.0 * sigma_theta)
        if sigma_theta and sigma_theta > 0 and math.isfinite(hi - lo)
        else float("nan")
    )
    if sigma_theta is None:
        st, msg = "warn", "The Q resolution is unknown; the dQ column is empty."
    elif resolution_source == "ridge" and sigma_theta <= 1.001 * pixel / math.sqrt(12.0):
        st, msg = "warn", (
            "The beam is narrower than a detector channel; dQ is the channel's limit, so the true "
            "resolution may be better."
        )
    elif resolution_source == "ridge" and math.isfinite(spread) and spread > 0.15:
        st, msg = (
            "warn",
            (
                f"The ridge width varies by {spread * 100:.0f} % between angles; dQ is the "
                "middle value "
                "(it also contains any sample curvature)."
            ),
        )
    else:
        st, msg = (
            "ok",
            f"The Q resolution comes from the {resolution_source} ({sigma_theta:.4f} deg of "
            "incidence angle).",
        )
    checks.append(
        _c("resolution", st, "Q resolution", msg, {"source": resolution_source, "spread": spread})
    )

    # 9. coupled scans put points of slightly different sample angle together
    if layout == "coupled":
        checks.append(
            _c(
                "layout",
                "warn",
                "Coupled scans",
                "The map is built from 2theta-omega scans, so one point combines slightly "
                "different sample angles. On simulated maps of this kind the error bars below "
                "about 1 deg were too small (by up to about three times) and the fitted angle "
                "offset was less reliable.",
                {"layout": layout},
            )
        )

    worst_s = max((_RANK[c["status"]] for c in checks), default=0)
    verdict = {0: "ok", 1: "check", 2: "fail"}[worst_s]
    return {"verdict": verdict, "usable": verdict != "fail", "checks": checks, "n_angles": n_angles}

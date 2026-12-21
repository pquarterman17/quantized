"""Later stages of a force-curve analysis: soft-contact fit, stiffness, adhesion. Pure.

Each takes the shared :class:`~quantized.calc.force_types.Ctx` of
``force_curve.analyze_force_curve`` and adds its quantities, notes and warnings.
"""

from __future__ import annotations

import numpy as np

from quantized.calc import force_adhesion, force_contact, force_mechanics
from quantized.calc.force_types import BranchOut, Ctx, quantity

__all__ = ["adhesion", "mechanics", "separation_check", "stiffness"]


def mechanics(ctx: Ctx) -> None:
    """Hertz or Sneddon fit of the approach; with contact="fit" its contact point is used."""
    st, prep, c, s = ctx.st, ctx.prep, ctx.contact, ctx.s
    model = st.model if st.model != "none" else "hertz"
    why = None
    if prep.approach is None or c is None or not c.ok:
        why = "needs an approach with a found contact point"
    elif ctx.nm_per_u is None or not prep.k:
        why = "needs the deflection in nm and the spring constant"
    if why is not None or prep.approach is None or c is None or ctx.nm_per_u is None or not prep.k:
        ctx.q["modulus"] = quantity(None, None, "MPa", "", why or "")
        return
    scale = ctx.nm_per_u
    start = max(0, c.index - 25)
    d_nm = ctx.d_rel["approach"] * scale
    if model == "dmt":
        # the tip jumps in at the bottom of a dip that can lie well before the crossing
        bl = ctx.bl["approach"]
        lo = bl.i1 if bl.ok else 0
        top = int(np.argmax(d_nm))
        if top > lo:
            start = min(start, max(0, lo + int(np.argmin(d_nm[lo : top + 1])) - 3))
    fit = force_mechanics.fit_mechanics(
        s * prep.approach.z, d_nm, prep.k, ctx.sigma * scale, c.p0,
        model, st.tip_radius_nm, st.half_angle_deg, st.poisson, start, st.fit_max_indent_nm,
    )  # fmt: skip
    if not fit.ok:
        ctx.q["modulus"] = quantity(None, None, "MPa", "", fit.reason or "")
        ctx.warns.append(f"no modulus: {fit.reason}")
        return
    label = {"hertz": "Hertz sphere", "dmt": "DMT sphere"}.get(model, "Sneddon cone")
    ctx.q["modulus"] = quantity(
        fit.modulus_mpa, fit.modulus_se_mpa, "MPa",
        f"{label}, Young's modulus, {fit.n} points, indentation to {fit.max_indent_nm:.3g} nm",
        fit.reason or "",
    )  # fmt: skip
    if fit.adhesion_nn is not None:
        ctx.q["adhesion_dmt"] = quantity(
            fit.adhesion_nn, fit.adhesion_se_nn, "nN", f"{label} fit: the pull-in force"
        )
    ctx.q["contact_point_fit"] = quantity(s * fit.p0, fit.p0_se, "nm", f"{label} fit")
    if fit.reason:
        ctx.warns.append(fit.reason)
    if st.contact == "fit":
        ctx.contact = force_contact.Contact(True, "fit", fit.p0, fit.p0_se, c.index, c.peak)
        ctx.q["contact_point"] = quantity(s * fit.p0, fit.p0_se, "nm", f"{label} fit")


def separation_check(ctx: Ctx, by: dict[str, BranchOut]) -> None:
    """In hard contact the separation stays at zero: record the median over the upper rise."""
    c = ctx.contact
    a = by.get("approach")
    if a is None or a.sep is None or c is None or not c.ok or ctx.slope is None or not ctx.slope.ok:
        return
    sel = ctx.d_rel["approach"] >= 0.5 * c.peak
    if np.count_nonzero(sel) >= 3:
        ctx.checks["contact_separation_median_nm"] = float(np.median(a.sep[sel]))


def stiffness(ctx: Ctx) -> None:
    sl, c, scale = ctx.slope, ctx.contact, ctx.nm_per_u
    asked = ctx.st.sensitivity_from_contact and ctx.sens_q is not None and ctx.unit == "V"
    if (
        sl is None or not sl.ok or scale is None or asked
    ):  # from the slope itself, it is 1 by construction
        return
    m, m_se = sl.slope * scale, sl.se * scale
    ctx.q["contact_slope"] = quantity(
        m, m_se, "nm/nm", "approach, 25 to 90 % of the rise", "1 = hard contact"
    )
    if m - 1.0 > max(3.0 * m_se, 0.05):
        ctx.warns.append(
            f"the deflection rises {m:.2f} times as fast as Z moves: a tip on a surface cannot do "
            "that, so the deflection sensitivity or the Z scale is wrong (often the Z sensor "
            "channel: compare its travel with the ramp velocity times the time)"
        )
    elif ctx.checks.get("contact_separation_median_nm", 0.0) > max(
        5.0 * ctx.sigma * scale, 0.02 * (c.peak * scale if c else 0.0)
    ):
        ctx.warns.append(
            "the separation stays above zero while the lever pushes: check the sensitivity "
            "and the Z scale"
        )
    k = ctx.prep.k
    if not k:
        return
    if 1.0 - m > 3.0 * m_se and m < 1.0:
        ctx.q["sample_stiffness"] = quantity(
            k * m / (1.0 - m), k * m_se / (1.0 - m) ** 2, "N/m", "springs in series: k m / (1 - m)"
        )
    elif m >= 1.0:
        ctx.q["sample_stiffness"] = quantity(
            None,
            None,
            "N/m",
            "",
            f"the slope is {m:.3f} +- {m_se:.3f}, not below 1: see the warning",
        )
    else:
        ctx.q["sample_stiffness"] = quantity(
            None, None, "N/m", "",
            f"the slope is {m:.3f} +- {m_se:.3f}: as steep as the lever, so the sample is stiffer "
            "than the measurement can tell",
        )  # fmt: skip


def _window_spread(ctx: Ctx, pr: np.ndarray, u: np.ndarray, zone_end: int, scale: float) -> float:
    """Half the range of the pull-off depth over baseline windows of 25 to 100 percent of the
    one found, plus the other sweep's baseline: where the far end is not flat (a slow recovery
    tail, drift) the window moves the depth, and that is part of its error."""
    bsr = ctx.bl["retract"]
    if not bsr.ok or bsr.mode != "auto" or "retract" in ctx.shared or bsr.i1 <= bsr.i0:
        return 0.0
    p_ff, u_ff = pr[::-1], u[::-1]
    depths: list[float] = []
    fracs = (0.25, 0.4, 0.55, 0.7, 0.85, 1.0)
    for frac in fracs:
        e = max(20, int(frac * bsr.i1))
        if e > bsr.i1:
            continue
        ref = float(np.mean(p_ff[:e]))
        slope, icpt = np.polyfit(p_ff[:e] - ref, u_ff[:e], 1)
        rel = u - (icpt + slope * (pr - ref))
        depths.append(-float(np.min(rel[: max(3, min(len(u), zone_end))])))
    # A steady drift of the depth with the window is a recovery tail (real, one-sided): all windows
    # count. A depth that jumps about is a wave being extrapolated: only the long windows count.
    steps = np.diff(depths)
    tail = len(steps) > 2 and bool(np.all(steps <= 0) or np.all(steps >= 0))
    if not tail:
        depths = depths[len(depths) // 2 :]
    ba = ctx.bl.get("approach")
    if ba is not None and ba.ok and ba.mode == "auto" and "approach" not in ctx.shared:
        rel = ctx.d_rel["retract"] + (bsr.at(pr) - ba.at(pr))
        depths.append(-float(np.min(rel[: max(3, min(len(u), zone_end))])))
    return 0.5 * (max(depths) - min(depths)) * scale if len(depths) > 1 else 0.0


def adhesion(ctx: Ctx, by: dict[str, BranchOut]) -> None:
    prep, s = ctx.prep, ctx.s
    if prep.retract is None:
        ctx.notes.append("no retract: the adhesion cannot be measured")
        return
    r = prep.retract
    pr = s * r.z
    n_nn = ctx.nN_per_u
    scale = n_nn if n_nn is not None else 1.0
    f_unit = "nN" if n_nn is not None else ctx.unit
    bsr = ctx.bl["retract"]
    zone_end = len(r.u)
    if bsr.ok and bsr.mode != "off" and bsr.i1 > bsr.i0:
        zone_end = min(len(r.u), len(r.u) - bsr.i1 + 3)
    sep_r = by["retract"].sep
    spread = _window_spread(ctx, pr, r.u, zone_end, scale)
    base_se = bsr.se_at(float(np.max(pr)) if len(pr) else 0.0) if bsr.ok else 0.0
    adh = force_adhesion.find_adhesion(
        ctx.d_rel["retract"] * scale, sep_r, ctx.sigma * scale, base_se * scale, ctx.wave * scale,
        zone_end, prep.k if (n_nn is not None and sep_r is not None) else None,
        bool(force_contact.saturated_extreme(pr, r.u, "min")),
        ctx.sigma * ctx.nm_per_u if ctx.nm_per_u is not None else 0.0,
        spread,
    )  # fmt: skip
    ctx.events = adh.events if adh.ok else 0
    if not adh.ok:
        ctx.q["adhesion_force"] = quantity(None, None, f_unit, "", adh.reason or "")
        ctx.warns.append(f"no adhesion value: {adh.reason}")
        return
    ctx.q["adhesion_force"] = quantity(
        adh.depth, adh.error, f_unit, "deepest point of the retract below the baseline"
    )
    if adh.events > 1:
        ctx.notes.append(
            f"{adh.events} separate pull-off events; the deepest is reported as the adhesion"
        )
    if adh.energy is not None and f_unit == "nN":
        ctx.q["adhesion_energy"] = quantity(
            adh.energy, adh.energy_error, "aJ",
            "area between the retract and the baseline, force against separation",
        )  # fmt: skip
    else:
        ctx.q["adhesion_energy"] = quantity(
            None,
            None,
            "aJ",
            "",
            adh.energy_reason or "needs the force and the separation in nN and nm",
        )

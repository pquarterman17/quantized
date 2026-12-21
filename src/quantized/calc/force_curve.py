"""Force curve analysis: baseline, contact point, separation, adhesion. Pure.

``analyze_force_curve`` takes the approach and/or retract of one curve and the
settings the user can override, and returns every number with where it came
from. Nothing is guessed: a missing spring constant or sensitivity leaves the
force (and with it the adhesion) empty and the axes in volts or nm; each fail-
closed case says why in ``Quantity.note``.

Conventions, stated once. ``p = s * Z`` grows toward the sample. ``d`` is the
baseline-corrected deflection, positive = pushed away from the sample.
Separation ``D = (p0 - p) + d`` (nm): zero where the tip touches, negative when
it indents. Force ``F = k * d`` (nN for k in N/m and d in nm), positive =
repulsive. In hard contact ``d`` grows as fast as ``p`` and ``D`` stays at 0,
which is the check printed with the result.

The stages (baseline, contact, calibration here; stiffness, adhesion and the
Hertz or Sneddon fit in ``force_stages``) share one :class:`Ctx`.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc import force_baseline, force_contact, force_stages
from quantized.calc.force_prepare import Branch, prepare_branches
from quantized.calc.force_types import (
    BranchOut,
    Ctx,
    ForceResult,
    ForceSettings,
    Quantity,
    quantity,
)

__all__ = ["BranchOut", "ForceResult", "ForceSettings", "Quantity", "analyze_force_curve"]

_NAMES = ("approach", "retract")


def _branches(ctx: Ctx) -> list[Branch]:
    return [b for b in (ctx.prep.approach, ctx.prep.retract) if b is not None]


def _far_first(b: Branch, s: int) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    p, u = s * b.z, b.u
    return (p, u) if b.name == "approach" else (p[::-1], u[::-1])


def _baselines(ctx: Ctx) -> None:
    """Fit each branch's own baseline, noise and waves; fall back to the other's."""
    st, s = ctx.st, ctx.s
    win_p: tuple[float, float] | None = None
    if st.baseline == "window":
        if st.baseline_window is None:
            raise ValueError("give the baseline range (Z from, Z to)")
        lo, hi = sorted(s * v for v in st.baseline_window)
        win_p = (lo, hi)
    for b in _branches(ctx):
        ctx.ff[b.name] = _far_first(b, s)
        ctx.bl[b.name] = force_baseline.fit_baseline(
            *ctx.ff[b.name], st.baseline, win_p, st.baseline_wave != "off"
        )
        wf = ctx.bl[b.name]
        if wf.ok and wf.omega > 0:
            ctx.notes.append(
                f"{b.name}: a tilt plus a sine wave (period {wf.wave_period:.3g} nm, amplitude "
                f"{wf.wave_amplitude:.3g} {ctx.unit}) was fitted to the baseline over "
                f"{wf.i1} points and removed; set the baseline wave to off for a straight line"
            )
    for name, fit in list(ctx.bl.items()):
        if fit.ok:
            continue
        other_name, other = next(
            ((n, o) for n, o in ctx.bl.items() if n != name and o.ok), ("", None)
        )
        if other is not None:
            ctx.shared.add(name)
            ctx.notes.append(f"{name}: {fit.reason}; the {other_name} baseline is used")
            ctx.bl[name] = other
        else:
            ctx.warns.append(f"{name}: {fit.reason}")
    good = [b for b in ctx.bl.values() if b.ok]
    if not good:
        raise ValueError("no baseline could be fitted: " + "; ".join(ctx.warns))
    ctx.sigma = float(np.nanmedian([b.sigma for b in good]))
    ctx.wave = float(max(b.wave for b in good))
    if ctx.prep.approach is not None and ctx.prep.retract is not None:
        ba, br = ctx.bl["approach"], ctx.bl["retract"]
        if ba.ok and br.ok and ba is not br and ctx.sigma > 0:
            p_ff = ctx.ff["approach"][0]
            pm = 0.5 * (float(np.max(p_ff)) + float(np.min(p_ff)))
            off = float(ba.at(pm) - br.at(pm))
            if abs(off) > 3.0 * ctx.sigma / np.sqrt(8):
                ctx.notes.append(
                    f"the two baselines differ by {abs(off):.3g} {ctx.unit} (drift between "
                    "approach and retract); each branch uses its own"
                )
    for b in _branches(ctx):
        line = ctx.bl[b.name].at(s * b.z) if ctx.bl[b.name].ok else np.zeros_like(b.z)
        ctx.base_curve[b.name] = np.asarray(line)
        ctx.d_rel[b.name] = b.u - line
    if any(b.mode == "auto" and b.ok and b.wave > 2.0 * b.sigma / 3.0 for b in good):
        ctx.warns.append(
            f"the baseline is not flat: slow waves of {ctx.wave:.3g} {ctx.unit} rms. The contact "
            "point, the adhesion and the energy are less certain; the errors include the waves "
            "that were measured on the part of the baseline that was found"
        )


def _contact(ctx: Ctx) -> None:
    """Contact point, contact slope and the checks that tell a hard contact from a soft one."""
    st, s, prep = ctx.st, ctx.s, ctx.prep
    if prep.approach is None:
        ctx.notes.append(
            "no approach: the contact point, separation and the stiffness cannot be found"
        )
        return
    pa = s * prep.approach.z
    d = ctx.d_rel["approach"]
    typed = None if st.contact_z is None else s * st.contact_z
    method = "crossing" if st.contact == "fit" else st.contact
    c = force_contact.find_contact(pa, d, ctx.sigma, method, typed, ctx.wave)
    bl = ctx.bl["approach"]
    gap = c.index - bl.i1
    # A jump to contact leaves a long stretch BELOW the baseline between the window and the
    # crossing;
    # a stretch above it that the line does not describe is a wave or a drift.
    between = d[bl.i1 : c.index] if c.ok else np.zeros(0)
    if (
        c.ok
        and st.baseline == "auto"
        and "approach" not in ctx.shared
        and bl.ok
        and gap > max(15, int(0.12 * len(pa)))
        and len(between)
        and float(np.median(between)) > -3.0 * ctx.sigma
    ):
        c = force_contact.Contact(
            False, c.method, float("nan"), float("nan"), 0, c.peak,
            f"the baseline line stops {gap} points before the contact: waves or drift the line "
            "cannot follow; set the baseline range by hand",
        )  # fmt: skip
    ctx.contact = c
    if c.ok:
        ctx.slope = force_contact.contact_slope(pa, d, c.index, c.peak)
    sat = force_contact.saturated_extreme(pa, prep.approach.u, "max")
    if sat:
        ctx.warns.append(
            f"the detector is flat at its maximum for {sat} points of the approach: the top of "
            "the contact is clipped and left out of the slope"
        )
    if c.ok and c.method == "crossing":
        c_line = force_contact.find_contact(pa, d, ctx.sigma, "line")
        if c_line.ok:
            ctx.foot = float(c_line.p0 - c.p0)
            ctx.checks["contact_foot_offset_nm"] = ctx.foot
            if abs(ctx.foot) > 2.0 * c.se:
                ctx.notes.append(
                    "the foot of the contact is curved (a straight line through the rise meets "
                    f"the baseline {abs(ctx.foot):.3g} nm away): a soft sample, so the crossing is "
                    "a late estimate of the contact point; a Hertz or Sneddon fit places it better"
                )


def _calibration(ctx: Ctx) -> None:
    """Sensitivity and spring constant: from the file or typed, or (only when asked) from the
    contact slope."""
    st, prep, c, sl = ctx.st, ctx.prep, ctx.contact, ctx.slope
    ctx.nm_per_u = prep.nm_per_u
    if st.sensitivity_from_contact:
        if ctx.unit != "V":
            ctx.warns.append(
                "the deflection is already in nm or N: the contact slope is not used for the "
                "sensitivity"
            )
        elif sl is None or not sl.ok or not sl.slope > 0:
            ctx.warns.append(
                "the sensitivity from the contact slope needs a clean contact rise: not set"
            )
        elif not (np.isfinite(sl.halves) and abs(sl.halves - 1.0) < 0.05) or (
            ctx.foot is not None and c is not None and abs(ctx.foot) > 2.0 * c.se
        ):
            ctx.warns.append(
                "the contact is not a hard one: the rise is not a straight line (the two halves "
                f"differ by {abs(sl.halves - 1) * 100:.0f} %) or its foot is curved. The "
                "sensitivity is not set"
            )
        else:
            ctx.nm_per_u = 1.0 / sl.slope
            ctx.sens_q = quantity(
                ctx.nm_per_u, sl.se / sl.slope**2, "nm/V", "contact slope (hard sample)"
            )
    elif prep.sensitivity:
        ctx.sens_q = quantity(prep.sensitivity, None, "nm/V", st.sensitivity_source or "typed")
    ctx.nN_per_u = prep.nN_per_u
    if ctx.unit == "V" and ctx.nm_per_u is not None and prep.k:
        ctx.nN_per_u = ctx.nm_per_u * prep.k
    elif ctx.unit == "nm" and prep.k:
        ctx.nN_per_u = prep.k
    if ctx.unit == "V" and ctx.nm_per_u is None:
        ctx.warns.append(
            "no deflection sensitivity (nm/V): the deflection stays in volts, no separation or "
            "force is given"
        )
    elif ctx.nN_per_u is None and ctx.unit != "nN":
        ctx.warns.append("no spring constant (N/m): the deflection stays in nm, no force is given")


def _report_contact(ctx: Ctx) -> None:
    c, s = ctx.contact, ctx.s
    if c is None:
        return
    if c.ok:
        ctx.q["contact_point"] = quantity(s * c.p0, c.se, "nm", c.method)
    else:
        ctx.q["contact_point"] = quantity(None, None, "nm", c.method, c.reason or "")
        ctx.warns.append(f"no contact point: {c.reason}")
    if c.ok and ctx.prep.retract is not None and ctx.st.contact != "typed":
        pr_ff = ctx.ff["retract"][0]
        c_r = force_contact.find_contact(
            pr_ff, ctx.d_rel["retract"][::-1], ctx.sigma, "crossing", None, ctx.wave
        )
        if c_r.ok:
            diff = float(c_r.p0 - c.p0)
            ctx.checks["contact_retract_minus_approach_nm"] = diff
            tol = 5.0 * float(np.hypot(c.se, c_r.se))
            if abs(diff) > max(tol, 3.0 * float(np.median(np.abs(np.diff(pr_ff))))):
                ctx.warns.append(
                    f"the approach and the retract put the contact point {abs(diff):.3g} nm "
                    "apart: check the baseline (waves or drift) and the contact point before "
                    "trusting the numbers"
                )


def _outputs(ctx: Ctx) -> list[BranchOut]:
    c, s = ctx.contact, ctx.s
    outs: list[BranchOut] = []
    for b in _branches(ctx):
        sep = None
        if c is not None and c.ok and ctx.nm_per_u is not None:
            sep = (c.p0 - s * b.z) + ctx.d_rel[b.name] * ctx.nm_per_u
        force = ctx.d_rel[b.name] * ctx.nN_per_u if ctx.nN_per_u is not None else None
        bl = ctx.bl[b.name]
        wz = None
        if bl.ok and bl.mode != "off" and b.name not in ctx.shared and bl.i1 > bl.i0:
            far_p = ctx.ff[b.name][0]
            ends = (float(far_p[bl.i0]) * s, float(far_p[bl.i1 - 1]) * s)
            wz = (min(ends), max(ends))
        outs.append(BranchOut(b.name, b.z, b.u, ctx.base_curve[b.name], sep, force, wz, b.dropped))
    return outs


def analyze_force_curve(
    approach: tuple[ArrayLike, ArrayLike] | None,
    retract: tuple[ArrayLike, ArrayLike] | None,
    st: ForceSettings,
) -> ForceResult:
    prep = prepare_branches(
        approach, retract, st.z_unit, st.defl_unit, st.spring_constant, st.sensitivity,
        st.z_direction, st.time_ordered,
    )  # fmt: skip
    ctx = Ctx(st, prep, prep.s, prep.unit, notes=list(prep.notes))
    _baselines(ctx)
    _contact(ctx)
    _calibration(ctx)
    _report_contact(ctx)
    if st.model != "none" or st.contact == "fit":
        force_stages.mechanics(ctx)
    outs = _outputs(ctx)
    by = {o.name: o for o in outs}
    force_stages.separation_check(ctx, by)
    force_stages.stiffness(ctx)
    force_stages.adhesion(ctx, by)
    if ctx.sens_q is not None:
        ctx.q["sensitivity"] = ctx.sens_q
    if prep.k:
        ctx.q["spring_constant"] = quantity(prep.k, None, "N/m", st.spring_source or "typed")
    unit = "nN" if ctx.nN_per_u is not None else ctx.unit
    scale = ctx.nN_per_u if ctx.nN_per_u is not None else 1.0
    return ForceResult(
        ctx.unit, tuple(outs), ctx.q, "toward" if ctx.s > 0 else "away", tuple(ctx.notes),
        tuple(ctx.warns), ctx.sigma * scale, unit, ctx.events, ctx.checks,
    )  # fmt: skip

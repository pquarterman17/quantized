"""What one model evaluation of a reflectivity request costs, and the cap on it.

One evaluation costs ~0.2 us per (point x layer row), 21x that with resolution smearing (0.45 s
for 20k smeared points in 5 layers, measured 2026-09-24; 0.095 us per unit on 2026-12-22). The
spin matrix engine, written element by element, kept between evaluations and run in up to four
threads, costs about twice a scalar curve per unit counted here (2026-12-22: six data sets of
4 cross sections of 95 points in 7 layers with a second domain, 111 ms with every curve on its
own grid = 1.34 M units at weight 2, 27 ms when the four curves of a set share a grid; one
call gives all four cross sections, shared by the channels of one grid). The SLD profiles a
result carries cost one unit per point and row each. A fit makes ~(n_free + 1) evaluations per
TRF step. The cap keeps one evaluation near a second; the deadline stops any fit at a
wall-clock budget and returns its best point.

Counted here, so that a request cannot hide its cost in a feature: every data set's own rows
(several data sets share the layer count of the first one), the second stack of a mixture or a
domain in every data set, the matrix engine, the sharp curve the refl1d-style smearing
averages (``n^2`` pairs), a smeared curve (the nodes of its shared grid,
``calc.refl_quad_grid.estimate_nodes``), a sample broadening (which smears points that had no
resolution), and the profiles a result is built with.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import HTTPException

from quantized.calc.refl_dead import declared_dead
from quantized.calc.refl_graded import default_slices
from quantized.calc.refl_model import layer_field
from quantized.calc.refl_quad_grid import estimate_nodes
from quantized.calc.refl_repeat import RepeatBlock, engine_row_count
from quantized.calc.refl_sets import PRIMARY, sample_name
from quantized.calc.refl_spin_model import needs_spin_matrix
from quantized.routes.reflectivity_models import ReflDreamRequest, ReflFitRequest

FIT_MAX_EVAL_UNITS = 4_000_000  # evaluations x layers, summed (a smeared curve: estimate_nodes)
MATRIX_WEIGHT = 2  # one matrix-engine call against one scalar curve
PROFILE_POINTS = 400  # the depth grid a result's SLD profiles are drawn on (more for repeats)
#: A resolution only a free broadening gives is not known here: this share of Q stands in.
_BROADENING_FRACTION = 0.03

Request = ReflFitRequest | ReflDreamRequest

#: A fit in a job (which shows progress and can be cancelled) may run longer than the 30 s of
#: the synchronous route: half a second per curve and free parameter, at most five minutes.
JOB_SECONDS_PER_CURVE_PARAMETER = 0.5
JOB_DEADLINE_MAX_S = 300.0


def job_deadline(req: Request, floor: float) -> float:
    """The wall-clock budget of a queued fit: ``floor`` for a small one, growing with the work
    (curves x free parameters) up to :data:`JOB_DEADLINE_MAX_S`."""
    free = sum(1 for p in req.parameters if p.vary and not p.tie and not p.expr)
    work = len(req.channels) * max(1, free)
    return min(JOB_DEADLINE_MAX_S, max(floor, JOB_SECONDS_PER_CURVE_PARAMETER * work))


def rows_of(req: Request, sample: str) -> int:
    """Engine rows of one sample's stack, from the layer indices its parameters name."""
    # Every sample has the first sample's layer rows (calc.refl_sets); a cell of its own that
    # names a further row is charged here and refused when the model is checked.
    idx = [lf[0] for p in req.parameters if (lf := layer_field(p.name))]
    prefix = f"{sample}."
    if sample != PRIMARY:
        idx += [lf[0] for p in req.parameters
                if p.name.startswith(prefix) and (lf := layer_field(p.name[len(prefix):]))]
    idx += [g.layer for g in req.graded]
    # A second stack (calc.refl_mixture) costs its own rows on every evaluation.
    second = [lf[0] for p in req.parameters
              if p.name.startswith("B.") and (lf := layer_field(p.name[2:]))]
    mixed = 1 + max(second) if second else 0
    values = {p.name: p.value for p in req.parameters}
    # Repeat blocks are written out in full wherever the rows are counted (the spin engine, the
    # profile), so a block of ``count`` periods costs ``count`` times its rows.
    sizes = [1] * (1 + max(idx, default=0))
    for g in req.graded:
        if 0 <= g.layer < len(sizes):
            sizes[g.layer] = g.slices or default_slices(values.get(f"L{g.layer}.thickness", 0.0))
    # A layer with dead layers (calc.refl_dead) is one to three rows, from what is declared.
    for i, d in declared_dead(p.name for p in req.parameters).items():
        if i < len(sizes) and sizes[i] == 1:
            sizes[i] = d.rows
    blocks = [RepeatBlock(r.first, r.last, r.count) for r in req.repeats
              if r.stack == "A" and 1 <= r.first <= r.last < len(sizes)]
    layers = engine_row_count(sizes, blocks)
    second_rows = mixed
    for r in req.repeats:
        if r.stack == "B" and 1 <= r.first <= r.last < second_rows:
            mixed += (r.count - 1) * (r.last - r.first + 1)
    return layers + mixed


def _uses(req: Request, name: str) -> bool:
    """Whether a parameter of that name can be anything but 0 (an instrument value)."""
    return any(p.name == name and (p.vary or p.tie or p.expr or p.value != 0.0)
               for p in req.parameters)


def _matrix(req: Request) -> bool:
    try:
        return needs_spin_matrix([p.model_dump() for p in req.parameters],
                                 [c.model_dump() for c in req.channels])
    except ValueError:
        return False  # refused with its own sentence when the model is checked


def _smear_nodes(ch: Any) -> int:
    """Evaluations of the sharp curve of one smeared channel (``calc.refl_quad``)."""
    q = np.asarray(ch.q, dtype=float)
    if ch.dq is not None:
        sigma = np.asarray(ch.dq, dtype=float)
    else:
        sigma = q * float(ch.resolution or _BROADENING_FRACTION)
    return estimate_nodes(q, np.maximum(sigma, 0.0))


def curve_units(req: Request) -> int:
    """Point-row units of the model curves of one evaluation."""
    rows = {s: rows_of(req, s) for s in {sample_name(c.stack) for c in req.channels}}
    matrix = _matrix(req)
    units = 0
    shared: set[tuple[str, tuple[float, ...]]] = set()
    for ch in req.channels:
        n, r = len(ch.q), rows[sample_name(ch.stack)]
        smeared = (ch.dq is not None or (ch.resolution or 0.0) > 0
                   or _uses(req, ch.sample_broadening))
        if ch.smearing == "data_points" and smeared:
            cost = n * r + n * n // 4
        else:
            cost = (_smear_nodes(ch) if smeared else n) * r
        if matrix and ch.spin:  # all four cross sections of a grid come from one call
            key = (sample_name(ch.stack), tuple(ch.q))
            if key in shared:
                continue
            shared.add(key)
            cost *= MATRIX_WEIGHT
        units += cost
    return units


def profile_units(req: Request) -> int:
    """Point-row units of the SLD profiles (and the magnetic ones) a result carries."""
    spins = {(sample_name(c.stack), c.spin in ("+", "+-")) for c in req.channels}
    matrix = _matrix(req)
    units = 0
    for sample in {s for s, _ in spins}:
        r = rows_of(req, sample)
        units += PROFILE_POINTS * r * sum(1 for s, _ in spins if s == sample)
        if matrix:
            units += PROFILE_POINTS * r
    return units


def eval_units(req: Request) -> int:
    return curve_units(req) + profile_units(req)


def rows_note(req: Request) -> str:
    """Where the rows come from, when repeat blocks multiply them."""
    if not req.repeats:
        return ""
    rows = max(rows_of(req, sample_name(c.stack)) for c in req.channels)
    return (f". With the repeats written out the stack has {rows:,} rows, and every row costs "
            "every point: lower a repeat count or use fewer points")


def check_units(req: Request, what: str) -> None:
    units = eval_units(req)
    if units > FIT_MAX_EVAL_UNITS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"this {what} would cost {units:,} point-layer evaluations per model "
                f"evaluation (limit {FIT_MAX_EVAL_UNITS:,}); narrow the Q window, "
                "use fewer points, layers or repeats, or drop resolution smearing"
                + rows_note(req)
            ),
        )

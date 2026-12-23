r"""The exact Jacobian of a reflectivity model: kernels, smearing and the chain to the parameters.

Pure calc layer. For every channel: the kernels give the curve and its derivative with respect to
every number they read (``calc.refl_grad_scalar``, ``calc.refl_grad_spin``); the free parameters'
derivatives of those numbers come from the cheap builders (``calc.refl_grad_inputs``); the two are
contracted INSIDE the resolution average, on the nodes the model's own smearing uses, so the
derivative curves are averaged on the same grid and partition as the value (the average is
linear in the curve). Scale, background, the mixture share and the angle offset are carried
alongside.

The grid of the average is anchored on the critical edges of the stack, which move with the
fitted values (``calc.refl_quad_anchor``). The derivative taken here is that of the exact
average with the grid held fixed. The motion of the anchored grid changes the quadrature error,
not the integral, so the difference to the slope of the discretised curve is the quadrature
error times ``sigma / h`` (the figure given in ``calc.refl_quad_anchor`` is about 1e-3 of the
slope for a 1e-6 error); ``tests/test_refl_grad_chain.py`` measures it.

Columns the exact path does not cover are differenced on the model, per column and channel,
and named in the report: a parameter whose builders change the stack's structure, the sample
broadening (it changes the width of every Gaussian), an angle offset under ``data_points``
smearing, and a parameter that moves a roughness that is exactly 0 (there the exact slope is 0
and a fit could never leave it: a forward step of 0.5 Angstrom gives the direction, as the old
finite differences did).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_edges import branch_points
from quantized.calc.refl_grad_inputs import Call, Inputs, Stencil, gather, stencil_for
from quantized.calc.refl_grad_scalar import parratt_grad
from quantized.calc.refl_grad_spin import spin_grad
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_instrument import channel_grid
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_outputs import channel_model
from quantized.calc.refl_period import stack_span
from quantized.calc.refl_smear import smear_linear
from quantized.calc.refl_spinflip import CHANNELS
from quantized.calc.reflectivity import gaussian_smear

__all__ = ["GradModel"]

F64 = NDArray[np.float64]
#: Step of the differenced columns (normalised units) and the roughness step (Angstrom).
H_DIFF = 1e-5
SIGMA_STEP = 0.5
HEAD_SCALE, HEAD_BG, HEAD_SHARE, HEAD_OFFSET, HEAD_WIDTH = range(5)


class GradModel:
    """One fit's model: evaluates curves with their Jacobian at a free vector ``x``."""

    def __init__(self, params: ReflParams, chans: list[ReflChannel],
                 masks: list[NDArray[np.bool_]], stack: ReflStack) -> None:
        self.params, self.chans, self.masks, self.stack = params, chans, masks, stack
        self.n_free = len(params.free)
        self.columns: dict[str, set[str]] = {}  # parameter name -> why it was differenced
        self.n_differenced = 0  # model evaluations spent on differenced columns
        self.n_sweeps = 0  # analytic Jacobian evaluations
        # The cross sections each data set's channels read (the backward sweep is per seed).
        self.wanted: dict[str, tuple[int, ...]] = {}
        for c in chans:
            if c.xs is not None:
                got = set(self.wanted.get(c.sample, ())) | {CHANNELS.index(c.xs)}
                self.wanted[c.sample] = tuple(sorted(got))

    # -- one evaluation point ----------------------------------------------------------------
    def jacobian(self, x: F64) -> tuple[list[F64], list[F64]]:
        """Per channel: the model on its points and its derivative with respect to the
        normalised free vector ``x`` (shape ``(points, n_free)``)."""
        self.n_sweeps += 1
        ev = _Point(self, x)
        models, jacs = [], []
        for i in range(len(self.chans)):
            m, j = ev.channel(i)
            models.append(m)
            jacs.append(j)
        return models, jacs


class _Point:
    def __init__(self, gm: GradModel, x: F64) -> None:
        self.gm = gm
        self.x = np.asarray(x, dtype=float)
        p = gm.params
        self.v = p.full(self.x)
        self.sten: Stencil = stencil_for(self.x)
        self.vs = [p.full(pt) for pt in self.sten.points]
        self.gathers: dict[Any, tuple[Inputs, F64, NDArray[np.bool_]]] = {}
        self.sections: dict[Any, F64] = {}

    # -- inputs and their derivatives ----------------------------------------------------------
    def inputs(self, ch: ReflChannel, st: ReflStack) -> tuple[Inputs, F64, NDArray[np.bool_]]:
        gm = self.gm
        mode_spin = bool(st.matrix and ch.spin)
        key = (ch.sample, None if mode_spin else ch.spin, mode_spin, ch.scale_name,
               ch.background_name, ch.offset_name, ch.broadening_name)
        hit = self.gathers.get(key)
        if hit is None:
            base = gather(ch, gm.params, self.v, st)
            k_n = gm.n_free
            vecs = [gather(ch, gm.params, v, st) for v in self.vs]
            d = np.zeros((base.vec.size, k_n))
            ok = np.ones(k_n, dtype=bool)
            for k in range(k_n):
                for idx, coef in self.sten.plan[k]:
                    g = base if idx < 0 else vecs[idx]
                    if g.signature != base.signature:
                        ok[k] = False
                        break
                    d[:, k] += coef * g.vec
                d[:, k] /= self.sten.steps[k]
            hit = (base, d, ok)
            self.gathers[key] = hit
        return hit

    # -- kernel curves -------------------------------------------------------------------------
    def _scalar(self, c: Call, inp: Inputs, d: F64, q: F64, res: Any) -> F64:
        k_n = d.shape[1]
        jt = d[c.start:c.start + c.size]
        scale, bg = inp.scale, inp.background
        ds, db = d[HEAD_SCALE], d[HEAD_BG]
        nb = len(c.blocks)

        def ev(qf: F64) -> F64:
            g = parratt_grad(qf, c.lay, c.blocks)
            val = scale * g.value + bg
            act = val > 0
            gth = np.concatenate([g.rows.reshape(qf.size, -1), g.tops[:, :nb]], axis=1)
            cols = scale * (gth @ jt) + g.value[:, None] * ds[None, :] + db[None, :]
            out = np.empty((k_n + 2, qf.size))
            out[0] = np.where(act, val, 0.0)
            out[1:k_n + 1] = (cols * act[:, None]).T
            out[k_n + 1] = scale * g.dq * act
            return out

        sm = gaussian_smear(q, res, ev, span=stack_span(c.lay, c.blocks),
                            edges=branch_points(c.lay))
        return ev(q) if sm is None else np.asarray(sm, dtype=float)

    def _spin(self, c: Call, sample: str, d: F64, q: F64, res: Any) -> F64:
        """(wanted, K + 2, n): the cross sections, their derivatives through the rows and Q."""
        key = (sample, c.which, q.tobytes(), None if res is None
               else np.asarray(res, dtype=float).tobytes())
        hit = self.sections.get(key)
        if hit is not None:
            return hit
        k_n = d.shape[1]
        jt = d[c.start:c.start + c.size]
        assert c.msld is not None and c.angle is not None
        seeds = self.gm.wanted[sample]

        def ev(qf: F64) -> F64:
            g = spin_grad(qf, c.lay, c.msld, c.angle, seeds=seeds)  # type: ignore[arg-type]
            gth = np.concatenate([g.rows.reshape(len(seeds), qf.size, -1), g.msld, g.angle], axis=2)
            out = np.empty((len(seeds), k_n + 2, qf.size))
            out[:, 0] = g.value
            out[:, 1:k_n + 1] = np.matmul(gth, jt).transpose(0, 2, 1)
            out[:, k_n + 1] = g.dq
            return out

        sm = gaussian_smear(q, res, ev, span=float(c.lay[1:-1, 0].sum()),
                            edges=branch_points(c.lay, c.msld))
        out = ev(q) if sm is None else np.asarray(sm, dtype=float)
        self.sections[key] = out
        return out

    def _arr(self, ch: ReflChannel, st: ReflStack, inp: Inputs, d: F64, q: F64, res: Any
             ) -> F64:
        """(K + 2, n): the channel's curve, its derivative columns and the Q row."""
        k_n = d.shape[1]
        f = inp.share
        if inp.mode == "spin":
            xs = CHANNELS.index(str(ch.xs))
            at = self.gm.wanted[st.sample].index(xs)
            secs = [self._spin(c, st.sample, d, q, res)[at] for c in inp.calls]
        else:
            secs = [self._scalar(c, inp, d, q, res) for c in inp.calls]
        out = secs[0]
        if len(secs) == 2:
            out = (1.0 - f) * secs[0] + f * secs[1]
            out[1:k_n + 1] += np.outer(d[HEAD_SHARE], secs[1][0] - secs[0][0])
        if inp.mode != "spin":
            return np.asarray(out, dtype=float)
        scale, bg = inp.scale, inp.background
        val = scale * out[0] + bg
        act = val > 0
        res_arr = np.empty_like(out)
        res_arr[0] = np.where(act, val, 0.0)
        cols = (scale * out[1:k_n + 1] + np.outer(d[HEAD_SCALE], out[0]) + d[HEAD_BG][:, None])
        res_arr[1:k_n + 1] = cols * act
        res_arr[k_n + 1] = scale * out[k_n + 1] * act
        return np.asarray(res_arr, dtype=float)

    # -- one channel ---------------------------------------------------------------------------
    def channel(self, i: int) -> tuple[F64, F64]:
        gm = self.gm
        ch, m = gm.chans[i], gm.masks[i]
        st = gm.stack.for_channel(ch)
        inp, d, ok = self.inputs(ch, st)
        k_n = gm.n_free
        q, res = channel_grid(ch, gm.params, self.v, m)
        if ch.smearing != "data_points" or res is None:
            arr = self._arr(ch, st, inp, d, q, res)
        else:
            sigma = np.asarray(res, dtype=float)
            sigma = sigma * q if sigma.ndim == 0 else sigma
            nodes = np.unique(q)
            if not np.any(sigma > 0) or nodes.size < 2:
                arr = self._arr(ch, st, inp, d, q, None)
            else:
                y = self._arr(ch, st, inp, d, nodes, None)
                arr = np.asarray(smear_linear(nodes, y, q, sigma), dtype=float)
        jac = arr[1:k_n + 1].T.copy()
        model = arr[0].copy()
        if np.any(d[HEAD_OFFSET]) and ch.smearing != "data_points":
            jac += np.outer(self._dq_doffset(ch, m, inp.offset) * arr[k_n + 1], d[HEAD_OFFSET])
        self._difference(i, ch, st, inp, d, ok, model, jac)
        return model, jac

    @staticmethod
    def _dq_doffset(ch: ReflChannel, m: NDArray[np.bool_], off: float) -> F64:
        lam = ch.wavelength[m] if isinstance(ch.wavelength, np.ndarray) else ch.wavelength
        assert lam is not None
        q0 = ch.q_all[m]
        theta = np.arcsin(np.clip(q0 * lam / (4.0 * math.pi), 0.0, 1.0))
        ang = theta + math.radians(off)
        qn = 4.0 * math.pi * np.sin(ang) / lam
        out = 4.0 * math.pi * np.cos(ang) / lam * (math.pi / 180.0)
        return np.asarray(np.where(qn > 1e-6, out, 0.0), dtype=float)

    # -- the columns the exact chain does not cover ----------------------------------------------
    def _difference(self, i: int, ch: ReflChannel, st: ReflStack, inp: Inputs, d: F64,
                    ok: NDArray[np.bool_], model: F64, jac: F64) -> None:
        gm = self.gm
        x = self.x
        for k in range(gm.n_free):
            why = ""
            col = d[:, k]
            if not ok[k]:
                why = "the model changes shape around it"
            elif col[HEAD_WIDTH] != 0.0:
                why = "sample broadening"
            elif ch.smearing == "data_points" and col[HEAD_OFFSET] != 0.0:
                why = "angle offset with data-point smearing"
            elif np.any(inp.zero_roughness & (col != 0.0)):
                why = "roughness of 0"
            if not why:
                continue
            name = gm.params.names[gm.params.free[k]]
            gm.columns.setdefault(name, set()).add(why)
            if why == "roughness of 0":
                step = SIGMA_STEP / float(np.max(np.abs(col[inp.zero_roughness & (col != 0.0)])))
                step = min(step, 1.0 - x[k]) if x[k] + step > 1.0 else step
                if step < 1e-9:
                    continue
                jac[:, k] = (self._model_at(i, ch, st, k, step) - model) / step
                continue
            lo_ok, hi_ok = x[k] - H_DIFF >= 0.0, x[k] + H_DIFF <= 1.0
            if lo_ok and hi_ok:
                jac[:, k] = (self._model_at(i, ch, st, k, H_DIFF)
                             - self._model_at(i, ch, st, k, -H_DIFF)) / (2 * H_DIFF)
            elif hi_ok:
                jac[:, k] = (self._model_at(i, ch, st, k, H_DIFF) - model) / H_DIFF
            else:
                jac[:, k] = (model - self._model_at(i, ch, st, k, -H_DIFF)) / H_DIFF

    def _model_at(self, i: int, ch: ReflChannel, st: ReflStack, k: int, shift: float) -> F64:
        gm = self.gm
        xp = self.x.copy()
        xp[k] += shift
        gm.n_differenced += 1
        return np.asarray(channel_model(ch, gm.params, gm.params.full(xp), gm.stack,
                                        gm.masks[i]), dtype=float)

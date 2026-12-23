"""The ridge offset without the bias of a falling curve: read it at fixed EXIT angle.

A ray that meets the sample at ``omega + o - eps`` (``o`` the angle offset, ``eps`` its place in the
beam) is measured at ``delta = 2theta - 2 omega = 2o - eps``. At one sample angle the steep curve
favours some rays over others, so the ridge in a strip sits lower than ``2o``, by about
``sigma^2 d(ln R)/d(theta)`` and by more where the curve bends. But the grazing angle of that ray is
``omega + delta - o``: points of equal ``u = omega + delta = 2theta - omega`` share it, whatever
their ``delta``. So the integral of each channel (each ``delta``) over one range of ``u`` sees the
same curve and the same footprint, and what differs between channels is the beam alone. The centre
of that profile is ``2o``, for any curve, with nothing modelled.

Not removed: a lopsided beam (the data cannot say which part of it the detector zero points at; the
skew of the profile widens the error), a bent sample (the ranges of ``u`` then disagree, which also
widens the error) and channel quantisation for a beam narrower than a channel. Pure numpy.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Protocol

import numpy as np

from quantized.calc.refl_map_strips import F, Strip

__all__ = ["ExitOffset", "exit_angle_offset"]

#: Points per step of sample angle in the integrals.
SUB = 8
#: Ranges of exit angle compared for the error.
BLOCKS = 5
#: Channels of each side window the background line is taken from.
FLANK = 6


class _Mask(Protocol):
    """The direct beam, as far as this module needs it: which channels of a strip it reaches."""

    def masks(self, s: Strip) -> np.ndarray[Any, np.dtype[np.bool_]]: ...


@dataclass
class ExitOffset:
    offset: float  # deg of 2theta
    error: float  # deg of 2theta, 1 sigma
    skew_shift: float  # deg of 2theta: how far a lopsided profile's peak may sit from its mean
    #: The beam: channel positions about ``offset`` (deg) and the share of the ridge in each,
    #: on a window wide enough to hold its tails.
    beam_x: F
    beam_m: F
    blur: float  # deg^2: width the interpolation onto a common grid added to it
    spread: float  # deg of 2theta: how far a range of exit angle differs, beyond 3 sigma of noise


def _fine(u: F, f: F) -> tuple[F, F]:
    """``f`` on a finer grid: a cubic through the logarithm (the curve falls by powers of ten and
    carries fringes), straight where ``f`` is not positive."""
    steps = np.arange(SUB) / SUB
    x = np.append((u[:-1, None] + np.diff(u)[:, None] * steps).ravel(), u[-1])
    y = np.interp(x, u, f)
    pos = f > 0
    if pos.sum() > 3:
        lx = np.log(np.where(pos, f, 1.0))
        slope = np.gradient(lx, np.maximum.accumulate(u + np.arange(u.size) * 1e-9))
        j = np.clip(np.searchsorted(u, x, side="right") - 1, 0, u.size - 2)
        h = np.maximum(u[j + 1] - u[j], 1e-12)
        t = (x - u[j]) / h
        cubic = (
            (2 * t**3 - 3 * t**2 + 1) * lx[j]
            + (t**3 - 2 * t**2 + t) * h * slope[j]
            + (-2 * t**3 + 3 * t**2) * lx[j + 1]
            + (t**3 - t**2) * h * slope[j + 1]
        )
        y = np.where(pos[j] & pos[j + 1], np.exp(np.minimum(cubic, 700.0)), y)
    return x, y


def _integral(u: F, f: F, a: float, b: float) -> float:
    """``f`` over ``[a, b]``; ``(u, f)`` already fine (see :func:`_fine`)."""
    x = np.concatenate([[a], u[(u > a) & (u < b)], [b]])
    y = np.interp(x, u, f)
    return float(np.sum(0.5 * np.diff(x) * (y[1:] + y[:-1])))


def _columns(
    strips: list[Strip], grid: F, half: float, centre: float, pixel: float, direct: _Mask | None
) -> tuple[F, F, F]:
    """``(u, net rate per channel, counting variance)`` of every angle at every ``delta`` in
    ``grid``; a strip that does not span the grid is left out."""
    u_all, net_all, var_all = [], [], []
    reach = half + (FLANK + 1) * pixel
    for s in strips:
        d = np.asarray(s.delta, dtype=float)
        ok = np.isfinite(s.counts)
        if d.size < 4 or d[0] > grid[0] or d[-1] < grid[-1]:
            continue
        dens = s.counts * s.atten / s.time / s.width
        var = (s.counts + 1.0) * (s.atten / s.time / s.width) ** 2
        rel = d - centre
        sides = []
        for m in (
            (rel < -half - pixel) & (rel >= -reach) & ok,
            (rel > half + pixel) & (rel <= reach) & ok,
        ):
            if m.sum() >= 3:
                sides.append((float(np.mean(dens[m])), float(np.mean(rel[m]))))
        if not sides:
            continue
        if len(sides) == 2:
            slope = (sides[1][0] - sides[0][0]) / (sides[1][1] - sides[0][1])
            base = sides[0][0] + slope * (grid - centre - sides[0][1])
        else:
            base = np.full(grid.size, sides[0][0])
        om = s.omega if s.omega_pt is None else np.interp(grid, d[ok], s.omega_pt[ok])
        value = np.interp(grid, d[ok], dens[ok])
        if direct is not None:  # the direct beam sits at a fixed 2theta, not at an exit angle
            value = np.where(np.interp(grid, d, direct.masks(s).astype(float)) > 0.0, np.nan, value)
        u_all.append(om + grid)
        net_all.append((value - base) * pixel)
        var_all.append(np.interp(grid, d[ok], var[ok]) * pixel**2)
    return np.array(u_all), np.array(net_all), np.array(var_all)


def _centre(x: F, mass: F) -> float:
    total = float(np.sum(mass))
    return float(np.sum(mass * x) / total) if total > 0 else float("nan")


def exit_angle_offset(
    strips: list[Strip],
    start: float,
    half: float,
    sigma: float,
    direct: _Mask | None = None,
) -> ExitOffset | None:
    """The offset from the profile at fixed exit angle, starting at ``start`` with a band of half
    width ``half``; ``sigma`` is the beam's spread. ``None`` when the angles of the map do not
    cover one common range of exit angle."""
    pixel = float(np.median([s.median_width for s in strips]))
    first = strips[len(strips) // 2].delta
    centre = start
    best: tuple[F, list[tuple[F, F]], F, F, float, float] | None = None
    for _ in range(3):
        # the detector's own channels where every angle has them at the same delta, else a grid
        k = np.nonzero(np.abs(first - centre) <= half + 0.5 * pixel)[0]
        fixed = k.size >= 3 and all(
            s.delta.size == first.size and np.max(np.abs(s.delta[k] - first[k])) < 0.05 * pixel
            for s in strips
        )
        if fixed:
            grid = np.asarray(first[k], dtype=float)
        else:
            n = int(math.ceil(half / pixel))
            grid = centre + pixel * np.arange(-n, n + 1)
        u, net, var = _columns(strips, grid, half, centre, pixel, direct)
        if u.ndim != 2 or u.shape[0] < 4:
            return None
        order = np.argsort(u, axis=0)
        u, net, var = (np.take_along_axis(v, order, axis=0) for v in (u, net, var))
        lost = np.where(np.isfinite(net), -np.inf, u).max(axis=0)  # masked points bound the range
        a = float(np.max(np.maximum(u[0], lost + 0.02)))
        b = float(np.min(u[-1]))
        if not b - a > 4.0 * pixel:
            return None
        net = np.nan_to_num(net)
        fine = [_fine(u[:, j], net[:, j]) for j in range(grid.size)]
        # the share of each channel that lies inside the band
        inside = np.clip((half - np.abs(grid - centre)) / pixel + 0.5, 0.0, 1.0)
        mass = np.array([_integral(*c, a, b) for c in fine]) * inside
        # A channel holds the rays of one pixel of delta, so its curve is taken half a pixel off
        # where the beam is steep: the profile is moved by (R(a) - R(b)) pixel^2 / (12 integral)
        ends = [sum(float(np.interp(e, *c)) for c in fine) for e in (a, b)]
        shift = pixel**2 / 12.0 * (ends[0] - ends[1]) / max(float(np.sum(mass)), 1e-30)
        new = _centre(grid, mass) - shift
        if not math.isfinite(new) or abs(new - centre) > half:
            return None
        centre = new
        best = (u, fine, var, mass, a, b)
        sampled = net
    assert best is not None
    u, fine, var, mass, a, b = best
    net = sampled
    total = float(np.sum(mass))
    grid_x = grid
    # counting error of the centre
    span = np.where((u >= a) & (u <= b), var, 0.0)
    du = np.gradient(u, axis=0)
    count = math.sqrt(
        float(np.sum(np.sum(span * du**2, axis=0) * (grid_x - centre) ** 2))
    ) / max(total, 1e-30)
    # agreement between ranges of exit angle (a bent sample, interpolation between coarse angles)
    edges = np.linspace(a, b, BLOCKS + 1)
    inside = np.clip((half - np.abs(grid_x - centre)) / pixel + 0.5, 0.0, 1.0)
    parts, weights, noises = [], [], []
    for lo, hi in zip(edges[:-1], edges[1:], strict=True):
        m = np.array([_integral(*c, lo, hi) for c in fine]) * inside
        v = np.where((u >= lo) & (u <= hi), var, 0.0)
        noise = math.sqrt(float(np.sum(np.sum(v * du**2, axis=0) * (grid_x - centre) ** 2)))
        t = float(np.sum(m))
        if t > 0 and noise / t < 0.5 * pixel:
            parts.append(_centre(grid_x, m))
            weights.append(1.0 / max(noise / t, 0.02 * pixel) ** 2)
            noises.append(noise / t)
    blocks = 0.0
    if len(parts) > 1:
        p, w = np.array(parts), np.array(weights)
        blocks = math.sqrt(float(np.sum(w * (p - centre) ** 2) / np.sum(w)) / (len(parts) - 1))
    # sample angles too coarse for the fringes: how much the centre moves on every other angle
    moved = []
    for first_row in (0, 1):
        half_set = [_fine(u[first_row::2, j], net[first_row::2, j]) for j in range(grid_x.size)]
        lo, hi = max(c[0][0] for c in half_set), min(c[0][-1] for c in half_set)
        m = np.array([_integral(*c, max(a, lo), min(b, hi)) for c in half_set]) * inside
        other = _centre(grid_x, m)
        if math.isfinite(other):
            moved.append(other - centre)
    coarse = math.sqrt(float(np.mean(np.square(moved)))) / 2.0 if moved else 0.0
    # channel quantisation: the centre of binned counts misses the true one by this much for a
    # beam of spread sigma (the first term of Sheppard's correction), and a fiftieth of a
    # channel for sharp beam edges
    quant = pixel / math.pi * math.exp(-2.0 * (math.pi * sigma / pixel) ** 2) + pixel / 50.0
    # a lopsided profile: mean minus mode is about mu3 / (2 sigma^2)
    pos = np.maximum(mass, 0.0)
    mean = _centre(grid_x, pos)
    mu2 = float(np.sum(pos * (grid_x - mean) ** 2) / np.sum(pos))
    mu3 = float(np.sum(pos * (grid_x - mean) ** 3) / np.sum(pos))
    skew = abs(mu3) / (2.0 * mu2) if mu2 > 0 else 0.0
    spread = max([0.0, *(abs(p - centre) - 3.0 * e for p, e in zip(parts, noises, strict=True))])
    error = math.sqrt(count**2 + blocks**2 + coarse**2 + quant**2 + skew**2)
    bx, bm, blur = _beam(strips, first, centre, half, pixel, direct)
    if bx.size == 0:
        bx, bm = grid_x - centre, mass
    return ExitOffset(
        float(centre), error, skew, bx, bm / max(float(np.sum(bm)), 1e-30), blur, spread
    )


def _blur(strips: list[Strip], grid: F) -> float:
    """The mean variance linear interpolation adds: ``f (1 - f) step^2`` for a grid point the
    fraction ``f`` of the way between two of a strip's channels."""
    added = []
    for s in strips:
        d = np.asarray(s.delta, dtype=float)
        if d.size > 1 and d[0] <= grid[0] and d[-1] >= grid[-1]:
            j = np.clip(np.searchsorted(d, grid, side="right") - 1, 0, d.size - 2)
            step = d[j + 1] - d[j]
            f = (grid - d[j]) / np.maximum(step, 1e-12)
            added.append(float(np.mean(f * (1.0 - f) * step**2)))
    return float(np.mean(added)) if added else 0.0


def _beam(
    strips: list[Strip],
    first: F,
    centre: float,
    half: float,
    pixel: float,
    direct: _Mask | None,
) -> tuple[F, F, float]:
    """The profile at fixed exit angle on a window reaching past the band, its background taken
    further out; empty when the strips are too short for that."""
    for wide in (1.8 * half + 2.0 * pixel, 1.3 * half + pixel):
        k = np.nonzero(np.abs(first - centre) <= wide)[0]
        grid = np.asarray(first[k], dtype=float)
        if k.size < 3 or any(
            s.delta.size != first.size or np.max(np.abs(s.delta[k] - grid)) >= 0.05 * pixel
            for s in strips
        ):
            n = int(math.ceil(wide / pixel))
            grid = centre + pixel * np.arange(-n, n + 1)
        u, net, _ = _columns(strips, grid, wide, centre, pixel, direct)
        if u.ndim != 2 or u.shape[0] < 4:
            continue
        order = np.argsort(u, axis=0)
        u, net = (np.take_along_axis(v, order, axis=0) for v in (u, net))
        lost = np.where(np.isfinite(net), -np.inf, u).max(axis=0)
        a, b = float(np.max(np.maximum(u[0], lost + 0.02))), float(np.min(u[-1]))
        if not b - a > 4.0 * pixel:
            continue
        net = np.nan_to_num(net)
        mass = np.array(
            [_integral(*_fine(u[:, j], net[:, j]), a, b) for j in range(grid.size)]
        )
        if float(np.sum(mass)) > 0:
            return grid - centre, mass, _blur(strips, grid)
    return np.empty(0), np.empty(0), 0.0

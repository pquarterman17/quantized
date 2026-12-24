"""Line cuts + projections from 2-D RSM DataStructs (ORIGIN_GAP_PLAN #18/#46).

Port + extension of MATLAB ``+bosonPlotter/extract2DLineCut.m``. The MATLAB
reference offered single nearest-row/column cuts (Shift/Ctrl+click) in angular
or Q space. Extended here:

- **width-averaged cuts** (``width > 0`` averages every row/column whose axis
  value falls within ±width/2 — a swath, not one detector line);
- **arbitrary segment cuts** (:func:`cut_segment` — any angle through the
  cloud, distance-parametrized, with optional perpendicular averaging);
- **integrated projections** (:func:`projection` — the full-map sum onto
  either axis; the "pixels" direction reproduces MATLAB's integrated 1-D
  fallback ``sum(intensityMap, 1)``).

Cuts work on the (frames × pixels) index grid via ``metadata.map_shape``, so
they are exact detector-line extractions for all three mesh kinds (mesh /
snapshot / coupled) IN ANGULAR SPACE, where a row/column genuinely IS
constant-omega / constant-2Theta. Segment cuts interpolate the scattered
cloud directly and need no grid. Every function returns a 1-D ``DataStruct``
ready for the library (plot, fit, export like any scan).

**RSM_CUTS_PLAN item 2 fix (this revision):** :func:`line_cut`'s
``space="q"`` path used to pick one whole grid row/column by nearest MEAN
Qz/Qx and label it a "fixed Q" cut. That is wrong: the (2Theta, Omega) grid
is curvilinear in reciprocal space (a rectangular angular mesh is a curved
fan in Q), so one detector row's actual Qz sweeps 79-99% of the map's WHOLE
Qz range, not a value near its mean (measured on the real corpus: epytaxy
98.1%, xrayutilities pixcel 98.8%, test_area 79.1% -- see
``tests/test_calc_linecut.py``). Whole-row/column selection is now used
ONLY for ``space="angular"`` (unchanged, still exact). For ``space="q"``,
:func:`line_cut` now masks a perpendicular BAND around the requested Qz/Qx
over the scattered cloud and bins along the free coordinate -- the same
mask-and-bin treatment ``calc.boxcut``'s Q-space path uses (item 3). See
:func:`line_cut`'s docstring for the exact band-width semantics. This
mirrors a latent, unfixed bug in the MATLAB reference
(``+bosonPlotter/extract2DLineCut.m:40-42``: ``meanQz = mean(map.Qz, 2);
[~, rowIdx] = min(abs(meanQz - clickY))``) that the original port
replicated faithfully; per the sibling-repo-first rule the MATLAB side is
REPORTED, not fixed, here -- see ``plans/PORT_CHECKLIST.md``.

The shared (N, M) grid reshape, the space -> (x, y, Intensity) scattered-
column selection, and the result-assembly helper used here live in
``calc/_rsm_grid.py`` (RSM_CUTS_PLAN item 1), so ``calc/sectorcut.py``
(arc/chi profiles) and ``calc/boxcut.py`` (box integration) build on the
exact same primitives instead of drifting copies — see that module's
docstring.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc._rsm_grid import (
    SPACES,
    bin_cloud,
    cut_result,
    full_grids,
    require_q,
    scatter_columns,
    step_edges,
)
from quantized.calc.interp2d import interpolate2d
from quantized.datastruct import DataStruct

__all__ = ["cut_segment", "line_cut", "projection"]


def line_cut(
    ds: DataStruct,
    *,
    direction: str,
    value: float,
    space: str = "angular",
    width: float = 0.0,
) -> DataStruct:
    """Horizontal / vertical cut through the map at a fixed axis value.

    ``direction='h'``: intensity vs the horizontal axis (2Theta, or Qx in
    Q-space) at fixed ``value`` on the vertical axis (secondary motor, or
    Qz). ``direction='v'``: intensity vs the vertical axis at fixed
    ``value`` on the horizontal axis (2Theta, or Qx).

    **Angular space** (``space='angular'``): on a mesh the (frames x
    pixels) grid is axis-aligned -- rows ARE constant-omega and columns
    constant-2Theta -- so a cut is an EXACT grid-line selection. Where the
    grid lines are not (``_rsm_grid.grid_alignment``: a snapshot map's
    columns, a coupled map's rows) the cut is instead the band mask + bin
    over the cloud described for Q space below, in degrees, with a default
    band of one grid step.
    ``width=0`` reproduces MATLAB ``extract2DLineCut``'s single
    nearest-line cut; ``width>0`` averages every line whose axis value
    lies within +-width/2 of ``value`` (falls back to the nearest single
    line when none do). Where the band mask applies but cannot (no point in
    the band, or a single-line grid with no step to size it) the nearest grid
    line is returned, with ``metadata.cut_fallback = "nearest_line"`` and the
    label saying so.

    **Q space** (``space='q'``, RSM_CUTS_PLAN item 2): the (2Theta, Omega)
    grid is curvilinear in reciprocal space, so unlike angular space a
    single detector row/column does NOT have a nearly-constant Qz/Qx --
    selecting a whole grid line by nearest mean-Q (this function's
    pre-fix behaviour, and the MATLAB reference's behaviour to this day;
    see the module docstring) silently returns a profile that sweeps most
    of the map's Q range instead of a fixed-Q line. Fixed here as an
    honest perpendicular BAND MASK over the scattered (Qx, Qz) cloud,
    binned along the free coordinate -- the same mask-and-bin treatment
    ``calc.boxcut``'s Q-space path uses: ``direction='h'`` masks
    ``|Qz - value| <= width/2`` and bins Qx into ``map_shape[1]`` bins
    (mean per bin, NaN where a bin has no points); ``direction='v'``
    mirrors it (mask Qx, bin Qz into ``map_shape[0]`` bins). ``width`` in
    Q space is therefore a genuine BAND HALF-WIDTH IN Ang^-1 -- a physical
    quantity, unlike angular space where it counts grid lines.
    ``width=0`` cannot select a zero-thickness band (no point sits at an
    exact Qz), so it auto-selects a single-detector-line-scale band
    instead: ``(Qz.max() - Qz.min()) / n_frames`` for ``direction='h'``
    (``(Qx.max() - Qx.min()) / n_pixels`` for ``'v'``) -- roughly the
    Q-space footprint of one detector line. The band actually applied is
    always recorded in the output metadata as ``cut_width_used`` (whether
    it came from ``width`` or the auto default), so a caller never has to
    guess it. Output is a single ``Intensity`` column in both spaces
    (consistent with this function's existing shape -- unlike the
    two-column ``[Intensity, "N points"]`` binned profiles in
    ``calc.sectorcut``/``calc.boxcut``); no uncertainty column is emitted.
    If Poisson error bars are needed, ``sigma = sqrt(sum(I))`` is
    defensible ONLY when ``ds.units`` reports raw counts -- never for
    counts-per-second (PANalytical XRDML often reports cps; scale by the
    counting time first).

    Raises ``ValueError`` for an unknown ``direction``/``space``, negative
    ``width``, a non-2-D or gridless dataset, missing Qx/Qz columns in Q
    space, or (Q space only) a fixed-Q band that selects no data.
    """
    if direction not in ("h", "v"):
        raise ValueError(f'direction must be "h" or "v", got "{direction}"')
    if space not in SPACES:
        raise ValueError(f"space must be one of {SPACES}, got {space!r}")
    if width < 0:
        raise ValueError("width must be >= 0")
    g = full_grids(ds)
    if space == "q":
        require_q(g)
        return _q_band_cut(ds, g, direction=direction, value=value, width=width)

    along = g["sec"] if direction == "h" else g["tt"]
    sel = np.mean(along, axis=1 if direction == "h" else 0)
    pick = np.abs(sel - value) <= width / 2.0
    if not pick.any():
        pick = np.zeros(sel.size, dtype=bool)
        pick[int(np.argmin(np.abs(sel - value)))] = True
    mine = g["sec_by_row"] if direction == "h" else g["tt_by_column"]
    other = g["tt_by_column"] if direction == "h" else g["sec_by_row"]
    fallback = False
    if not (mine and (other or int(pick.sum()) == 1)):
        band = _angular_band_cut(ds, g, direction=direction, value=value, width=width)
        if band is not None:
            return band
        fallback = True  # nothing to band: the nearest grid line, flagged
        pick = np.zeros(sel.size, dtype=bool)
        pick[int(np.argmin(np.abs(sel - value)))] = True

    if direction == "h":
        x_grid = g["tt"]
        x = np.mean(x_grid[pick, :], axis=0)
        y = np.mean(g["i"][pick, :], axis=0)
        fixed_name = g["sec_name"]
        x_name = g["tt_name"]
    else:
        x_grid = g["sec"]
        x = np.mean(x_grid[:, pick], axis=1)
        y = np.mean(g["i"][:, pick], axis=1)
        fixed_name = g["tt_name"]
        x_name = g["sec_name"]

    unit_ax = "deg"
    centre = float(np.mean(sel[pick]))
    tag = "H-cut" if direction == "h" else "V-cut"
    label = f"{tag} {fixed_name}≈{centre:.6g} {unit_ax}"
    if fallback:
        label += " (nearest line)"
    elif width > 0:
        label += f" ±{width / 2:.4g}"
    extra = {"cut_direction": direction, "cut_value": centre,
             "cut_width": width, "cut_space": space, "n_lines": int(pick.sum())}
    if fallback:
        extra["cut_fallback"] = "nearest_line"
    return cut_result(
        x, y, label=label, x_name=x_name, x_unit=unit_ax, unit=g["unit"], ds=ds, extra=extra,
    )


def _angular_band_cut(
    ds: DataStruct,
    g: dict[str, Any],
    *,
    direction: str,
    value: float,
    width: float,
) -> DataStruct | None:
    """Fixed-angle cut of a map whose grid lines do not hold that angle fixed,
    or None when there is no band to take (no step, or no point inside it)."""
    coord = (g["sec"] if direction == "h" else g["tt"]).ravel()
    free = (g["tt"] if direction == "h" else g["sec"]).ravel()
    coord_step, free_step = (
        (g["sec_step"], g["tt_step"]) if direction == "h" else (g["tt_step"], g["sec_step"])
    )
    fixed_name, free_name = (
        (g["sec_name"], g["tt_name"]) if direction == "h" else (g["tt_name"], g["sec_name"])
    )
    intensity = g["i"].ravel()
    w = width if width > 0 else coord_step
    mask = np.abs(coord - value) <= w / 2.0 * (1.0 + 1e-9)
    if not (coord_step > 0 and mask.any()):
        return None
    x, profile = bin_cloud(free[mask], intensity[mask], step_edges(free, free_step), mean=True)
    tag = "H-cut" if direction == "h" else "V-cut"
    label = f"{tag} {fixed_name}≈{value:.6g} deg (band ±{w / 2:.4g})"
    return cut_result(
        x, profile, label=label, x_name=free_name, x_unit="deg", unit=g["unit"], ds=ds,
        extra={"cut_direction": direction, "cut_value": value, "cut_width": width,
               "cut_width_used": w, "cut_space": "angular", "n_points": int(mask.sum())},
    )


def _q_band_cut(
    ds: DataStruct,
    g: dict[str, Any],
    *,
    direction: str,
    value: float,
    width: float,
) -> DataStruct:
    """Fixed-Qx/Qz cut: perpendicular-band mask + bin over the scattered Q cloud.

    The honest replacement for a curvilinear grid's nearest-mean-row/column
    selection -- see :func:`line_cut`'s docstring for the full semantics.
    """
    qx, qz, intensity, _axis_unit, intensity_unit, _x_name, _y_name = scatter_columns(ds, "q")
    n, m = g["qx"].shape

    if direction == "h":
        coord, free, n_bins, n_lines = qz, qx, m, n
        fixed_name, free_name = "Qz", "Qx"
    else:
        coord, free, n_bins, n_lines = qx, qz, n, m
        fixed_name, free_name = "Qx", "Qz"

    span = float(np.nanmax(coord) - np.nanmin(coord))
    w = width if width > 0 else (span / n_lines if n_lines > 0 else 0.0)
    mask = (
        (np.abs(coord - value) <= w / 2.0) & np.isfinite(coord) & np.isfinite(intensity)
    )
    if not mask.any():
        raise ValueError(
            f"no Q-space points within |{fixed_name} - {value:g}| <= {w / 2:g} Ang^-1 "
            "of the requested fixed-Q value (fixed-Q band selects no data)"
        )

    edges = np.linspace(float(np.nanmin(free)), float(np.nanmax(free)), n_bins + 1)
    sum_i, _ = np.histogram(free[mask], bins=edges, weights=intensity[mask])
    counts, _ = np.histogram(free[mask], bins=edges)
    with np.errstate(invalid="ignore", divide="ignore"):
        profile = np.asarray(np.where(counts > 0, sum_i / counts, np.nan), dtype=float)
    centres = (edges[:-1] + edges[1:]) / 2.0

    tag = "H-cut" if direction == "h" else "V-cut"
    label = f"{tag} {fixed_name}≈{value:.6g} Ang^-1 (band ±{w / 2:.4g} Ang^-1)"
    return cut_result(
        centres, profile, label=label, x_name=free_name, x_unit="Ang^-1",
        unit=intensity_unit, ds=ds,
        extra={
            "cut_direction": direction,
            "cut_value": value,
            "cut_width": width,
            "cut_width_used": w,
            "cut_space": "q",
            "n_points": int(mask.sum()),
        },
    )


def cut_segment(
    ds: DataStruct,
    *,
    p0: tuple[float, float],
    p1: tuple[float, float],
    n: int = 200,
    width: float = 0.0,
    space: str = "angular",
) -> DataStruct:
    """Arbitrary straight cut from ``p0`` to ``p1`` through the scattered cloud.

    Coordinates are ``_rsm_grid.scatter_columns``'s resolved pair for
    ``space='angular'`` (``(2Theta, <axis1>)`` for a normal RSM mesh, or
    e.g. ``(Phi, Psi)`` for a pole figure with no 2Theta column) or
    ``(Qx, Qz)`` for ``space='q'``. Samples ``n`` points along the segment by
    linear scattered interpolation; ``width>0`` additionally averages 7
    parallel lines spread over ±width/2 perpendicular to the cut (NaN outside
    the data hull is ignored). x = distance from ``p0``.
    """
    if space not in SPACES:
        raise ValueError(f"space must be one of {SPACES}, got {space!r}")
    if not ds.metadata.get("is2D"):
        raise ValueError("dataset is not a 2-D map (metadata.is2D not set)")
    if n < 2:
        raise ValueError("n must be >= 2")
    if width < 0:
        raise ValueError("width must be >= 0")
    xs, ys, iv, unit_ax, unit, _x_name, _y_name = scatter_columns(ds, space)

    d = np.asarray([p1[0] - p0[0], p1[1] - p0[1]], dtype=float)
    length = float(np.hypot(*d))
    if length <= 0:
        raise ValueError("p0 and p1 must be distinct points")
    d /= length
    perp = np.asarray([-d[1], d[0]])
    t = np.linspace(0.0, length, n)
    base_x = p0[0] + t * d[0]
    base_y = p0[1] + t * d[1]

    offsets = np.linspace(-width / 2.0, width / 2.0, 7) if width > 0 else np.asarray([0.0])
    xq = (base_x[None, :] + offsets[:, None] * perp[0]).ravel()
    yq = (base_y[None, :] + offsets[:, None] * perp[1]).ravel()
    zq = np.asarray(
        interpolate2d(xs, ys, iv, xq, yq, method="linear")["zq"], dtype=float
    ).reshape(offsets.size, n)
    with np.errstate(invalid="ignore"):
        y = np.nanmean(zq, axis=0)

    label = (
        f"Cut ({p0[0]:.5g}, {p0[1]:.5g})→({p1[0]:.5g}, {p1[1]:.5g}) "
        f"[{'Q' if space == 'q' else 'angular'}]"
    )
    if width > 0:
        label += f" ±{width / 2:.4g}"
    return cut_result(
        t, y, label=label, x_name="Distance", x_unit=unit_ax, unit=unit, ds=ds,
        extra={"cut_p0": list(p0), "cut_p1": list(p1), "cut_width": width,
               "cut_space": space, "cut_samples": int(n)},
    )


def projection(
    ds: DataStruct,
    *,
    axis: str = "pixels",
    space: str = "angular",
) -> DataStruct:
    """Collapse the whole map onto one axis.

    ``axis='pixels'``: sum over frames → intensity vs 2Theta (or Qx) — exactly
    MATLAB importXRDML's integrated 1-D fallback for a mesh.
    ``axis='frames'``: sum over pixels → intensity vs the secondary motor
    (or Qz) — a rocking-curve-like profile.

    In angular space where the grid lines do not hold that angle fixed, the
    sum is taken by binning every point on its own angle.

    **Q space returns the MEAN intensity per Qx (Qz) bin, not a sum**
    (``metadata.quantity`` says which). The angular mesh is not uniform in Q,
    so a sum per bin imprints the point density on the profile (a flat map
    came out as a sawtooth). The mean does not depend on it. Every point is
    binned on its own Q; bins are never narrower than the data fill
    (``_q_edges``); a bin with no points (outside the footprint) is NaN, and
    non-finite intensities are left out of the mean.
    """
    if axis not in ("pixels", "frames"):
        raise ValueError(f'axis must be "pixels" or "frames", got "{axis}"')
    if space not in SPACES:
        raise ValueError(f"space must be one of {SPACES}, got {space!r}")
    g = full_grids(ds)
    if space == "q":
        require_q(g)
    pixels = axis == "pixels"
    sum_axis = 0 if pixels else 1
    unit_ax = "deg" if space == "angular" else "Ang^-1"
    if space == "q":
        x_name = "Qx" if pixels else "Qz"
        coord = g["qx"] if pixels else g["qz"]
        x, y = bin_cloud(coord.ravel(), g["i"].ravel(), _q_edges(coord), mean=True)
    else:
        x_name = g["tt_name"] if pixels else g["sec_name"]
        grid = g["tt"] if pixels else g["sec"]
        kept_step = g["tt_step" if pixels else "sec_step"]
        if g["tt_by_column" if pixels else "sec_by_row"] or not kept_step > 0:
            x = np.mean(grid, axis=sum_axis)
            y = np.sum(g["i"], axis=sum_axis)
        else:
            edges = step_edges(grid, kept_step)
            x, y = bin_cloud(grid.ravel(), g["i"].ravel(), edges, mean=False)

    quantity = "mean" if space == "q" else "sum"
    what = f"mean per {x_name} bin" if space == "q" else f"Σ{'frames' if pixels else 'pixels'}"
    label = f"Projection {what} → I vs {x_name}"
    return cut_result(
        x, y, label=label, x_name=x_name, x_unit=unit_ax, unit=g["unit"], ds=ds,
        extra={"cut_axis": axis, "cut_space": space, "quantity": quantity},
    )


def _q_edges(coord: np.ndarray) -> np.ndarray:
    """Bin edges over a (frames x pixels) Q coordinate: as fine as the longer
    grid side while every bin holds a point, and never finer than needed by the
    largest step between neighbouring points (which cannot leave a gap inside
    the footprint)."""
    flat = coord[np.isfinite(coord)]
    lo, hi = float(np.min(flat)), float(np.max(flat))
    steps = [np.abs(np.diff(coord, axis=a)) for a in (0, 1) if coord.shape[a] > 1]
    step = max((float(np.nanmax(s)) for s in steps), default=0.0)
    finest = max(coord.shape)
    coarsest = max(1, min(finest, int((hi - lo) / step))) if step > 0 else 1
    n = finest
    while n > coarsest and not np.histogram(flat, bins=n, range=(lo, hi))[0].all():
        n = max(coarsest, int(n * 0.95))
    return np.linspace(lo, hi, n + 1)

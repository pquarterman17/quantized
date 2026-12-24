"""Shared grid/result internals for the RSM cut families (linecut / sectorcut /
boxcut).

Promoted out of ``calc/linecut.py`` (RSM_CUTS_PLAN item 1) once a second cut
family (``calc/sectorcut.py``) needed the exact same building blocks: reshape
a scattered 2-D DataStruct back to its ``(N frames, M pixels)`` grid, pick
scattered (coordinate, intensity) columns for a given space, and assemble a
1-D result DataStruct with consistent metadata. A third family
(``calc/boxcut.py``, item 3) and a periodic-axis mask (pole figures, also
item 3) reuse these too — so this module is the ONE place all three cut
families read a map and write a result, and they cannot drift against each
other on grid convention or metadata shape.

The leading underscore in the MODULE name marks it package-internal (import
``quantized.calc._rsm_grid`` from ``calc/`` siblings only, never from
``routes/``); its members carry no underscore prefix of their own.

``full_grids`` / ``require_q`` / ``cut_result`` / ``SPACES`` are a verbatim
move of ``linecut.py``'s former ``_full_grids`` / ``_require_q`` /
``_cut_result`` / ``_SPACES`` — same behaviour, so ``line_cut`` and
``projection`` (which still reshape the whole map) are unaffected.
``cut_result`` gained two OPTIONAL keyword parameters (``labels``,
``parser_name``) so sector/chi/box's two-column ``[Intensity, "N points"]``
output can go through the same assembler; every existing linecut.py call
site omits both and gets the exact old defaults
(``labels=("Intensity",)``, ``parser_name="line_cut"``), so behaviour there
is byte-for-byte unchanged. ``scatter_columns`` is NEW here — it hoists the
inline column/unit-selection block that used to live directly inside
``cut_segment`` (space -> (x, y) coordinate columns + Intensity, with no
grid reshape — works on any scattered cloud, gridded or not) so segment
cuts, box's cloud path, and the sector/chi profiles all read columns the
same way. ``wrap_mask`` is also NEW: it replaces MATLAB
``+bosonPlotter/extract2DArcIntegral.m``'s three-branch azimuthal sector
mask (full-circle / non-wrapping / wrapping — see that file) with a single
rebase formula, used by the sector mask, the chi-profile binning domain,
AND box's periodic (pole-figure) axis.

``resolve_angular_axes`` (RSM_CUTS_PLAN item 19) is the ONE place
``space="angular"``'s (primary, secondary) column PAIR is decided.
``full_grids`` and ``scatter_columns`` both call it instead of each
hardcoding ``"2Theta"`` — two copies of this rule would drift, which is
the entire reason this module exists. It prefers the historical
``("2Theta", axis1_name)`` pair whenever the dataset carries a ``"2Theta"``
column (every 2Theta/omega-family RSM mesh does — byte-identical for
every path that predates pole figures), and falls back to the dataset's
own labels otherwise: a pole figure
(``xrayutilities_polefig_point.xrdml``: labels
``["Phi", "Psi", "Intensity"]``, ``axis1_name="Psi"``) has no ``"2Theta"``
column, so ``axis1_name`` names the secondary (tilt) axis and the one
remaining non-Intensity column is the primary (azimuth) axis. Both
functions now also RETURN the resolved name(s) (``full_grids``'s
``"tt_name"``; ``scatter_columns``'s trailing ``x_name, y_name``) so
callers label a cut with the axis it actually came from instead of a
literal ``"2Theta"`` — a pole-figure cut used to be mislabelled that way
and, worse, crashed before it got that far
(``ValueError: tuple.index(x): x not in tuple``, a leaked internal from
``tuple.index``); ``resolve_angular_axes`` raises a domain ``ValueError``
naming the dataset's actual ``labels`` instead.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct

__all__ = [
    "SPACES",
    "bin_cloud",
    "cut_result",
    "full_grids",
    "grid_alignment",
    "require_finite",
    "require_q",
    "resolve_angular_axes",
    "scatter_columns",
    "step_edges",
    "wrap_mask",
]

SPACES = ("angular", "q")


def require_finite(**params: float) -> None:
    """Reject NaN/Inf geometry parameters at the public entry point.

    Without this, a non-finite bound propagates into numpy and surfaces as
    something that blames the wrong thing: ``x_max=inf`` reached
    ``binned_statistic`` as ``cannot convert float NaN to integer``,
    ``angle=inf`` as ``math domain error``, and ``x_min=nan`` masked every
    point so the caller was told ``box selects no data`` — sending them
    hunting for a data problem that does not exist. Named here, once, so
    every cut family reports the offending PARAMETER instead
    (RSM_CUTS_PLAN item 21; found by adversarial probing, not by a test).
    """
    bad = [f"{k}={v!r}" for k, v in params.items() if not math.isfinite(v)]
    if bad:
        raise ValueError(f"non-finite parameter(s): {', '.join(sorted(bad))}")


def resolve_angular_axes(ds: DataStruct) -> tuple[str, str]:
    """Resolve the ``space="angular"`` (primary, secondary) column-name pair.

    Prefers ``("2Theta", axis1_name)`` whenever the dataset carries a
    ``"2Theta"`` column — every 2Theta/omega-family RSM mesh does, so this
    branch is byte-identical to the pre-item-19 hardcoded lookup. Otherwise
    falls back to the dataset's own labels: ``axis1_name`` (already set by
    the parser, e.g. ``"Psi"`` for a pole figure's tilt axis) names the
    SECONDARY axis, and the single remaining non-Intensity column (e.g.
    ``"Phi"``) is the PRIMARY axis. See the module docstring for the full
    rationale; this is the one place both :func:`full_grids` and
    :func:`scatter_columns` resolve the pair, so they cannot drift.

    Raises ``ValueError`` naming the dataset's actual ``labels`` when
    neither branch resolves cleanly (no ``"2Theta"``, and either
    ``axis1_name`` is not itself a column or there is not exactly one other
    non-Intensity column left to call "primary") — the domain-specific
    replacement for the ``tuple.index(x): x not in tuple`` internal error a
    bare ``ds.column("2Theta")`` used to leak.
    """
    labels = list(ds.labels)
    axis1_name = str(ds.metadata.get("axis1_name", "Omega"))
    if "2Theta" in labels:
        return "2Theta", axis1_name

    others = [lbl for lbl in labels if lbl != "Intensity"]
    primary_candidates = [lbl for lbl in others if lbl != axis1_name]
    if axis1_name not in others or len(primary_candidates) != 1:
        raise ValueError(
            "cannot resolve an angular axis pair for this dataset: no "
            f"'2Theta' column, and axis1_name={axis1_name!r} is not exactly "
            "one of two non-Intensity columns among this dataset's labels "
            f"{tuple(labels)}"
        )
    return primary_candidates[0], axis1_name


def full_grids(ds: DataStruct) -> dict[str, Any]:
    """Reshape the scattered 2-D DataStruct to full (N, M) per-point grids."""
    if not ds.metadata.get("is2D"):
        raise ValueError("dataset is not a 2-D map (metadata.is2D not set)")
    shape = ds.metadata.get("map_shape")
    if not shape or len(shape) != 2:
        raise ValueError(
            "dataset has no regular (frames x pixels) grid (map_shape missing) -- "
            "use cut_segment, which works on the scattered cloud"
        )
    n, m = int(shape[0]), int(shape[1])
    primary_name, axis1_name = resolve_angular_axes(ds)
    out: dict[str, Any] = {
        "tt": ds.column(primary_name).reshape(n, m),
        "sec": ds.column(axis1_name).reshape(n, m),
        "i": ds.column("Intensity").reshape(n, m),
        "qx": None,
        "qz": None,
        "sec_name": axis1_name,
        "tt_name": primary_name,
        "unit": ds.units[list(ds.labels).index("Intensity")],
    }
    if "Qx" in ds.labels and "Qz" in ds.labels:
        out["qx"] = ds.column("Qx").reshape(n, m)
        out["qz"] = ds.column("Qz").reshape(n, m)
    out.update(grid_alignment(out["tt"], out["sec"]))
    return out


def grid_alignment(tt: NDArray[np.float64], sec: NDArray[np.float64]) -> dict[str, Any]:
    """Which grid lines really hold one axis value, plus the grid's two steps.

    ``map_shape`` only says the cloud is (frames x pixels). A PIXcel
    "snapshot" map moves the 2theta window with every frame (a column is NOT
    one 2theta) and a "coupled" map sweeps omega inside every frame (a row is
    NOT one omega). ``tt_by_column`` / ``sec_by_row`` are True when every
    column / row is constant to 10 % of a step; ``tt_step`` is the pixel step
    along a frame and ``sec_step`` the frame-to-frame step.
    """
    n, m = tt.shape
    tt_step = float(np.median(np.abs(np.diff(tt, axis=1)))) if m > 1 else 0.0
    sec_step = float(np.median(np.abs(np.diff(sec, axis=0)))) if n > 1 else 0.0
    return {
        "tt_step": tt_step,
        "sec_step": sec_step,
        "tt_by_column": bool(np.all(np.ptp(tt, axis=0) <= 0.1 * tt_step)),
        "sec_by_row": bool(np.all(np.ptp(sec, axis=1) <= 0.1 * sec_step)),
    }


def step_edges(coord: NDArray[np.float64], step: float) -> NDArray[np.float64]:
    """Bin edges of width ``step`` with the data's own lattice at the bin centres."""
    lo, hi = float(np.nanmin(coord)), float(np.nanmax(coord))
    if not step > 0:
        step = hi - lo or 1.0
    n_bins = int(round((hi - lo) / step)) + 1
    return np.asarray(lo + step * (np.arange(n_bins + 1) - 0.5), dtype=float)


def bin_cloud(
    coord: NDArray[np.float64],
    intensity: NDArray[np.float64],
    edges: NDArray[np.float64],
    *,
    mean: bool,
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """(bin centres, per-bin sum or mean of intensity); NaN where a bin is empty."""
    ok = np.isfinite(coord) & np.isfinite(intensity)
    total, _ = np.histogram(coord[ok], bins=edges, weights=intensity[ok])
    counts, _ = np.histogram(coord[ok], bins=edges)
    value = total / np.maximum(counts, 1) if mean else total
    profile = np.asarray(np.where(counts > 0, value, np.nan), dtype=float)
    return np.asarray((edges[:-1] + edges[1:]) / 2.0, dtype=float), profile


def require_q(g: dict[str, Any]) -> None:
    if g["qx"] is None:
        raise ValueError("dataset has no Qx/Qz columns -- Q-space cut unavailable")


def scatter_columns(
    ds: DataStruct, space: str
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], str, str, str, str]:
    """Scattered (x, y, Intensity) columns for ``space`` — no grid reshape.

    ``space='angular'`` -> :func:`resolve_angular_axes`'s pair (``(2Theta,
    axis1_name)`` when the dataset has a 2Theta column, else the dataset's
    own columns — e.g. ``(Phi, Psi)`` for a pole figure); ``space='q'`` ->
    ``(Qx, Qz)`` (raises if the dataset carries no Q columns). Returns
    ``(xs, ys, intensity, axis_unit, intensity_unit, x_name, y_name)`` —
    the resolved column NAMES are returned alongside the arrays (item 19)
    so a caller labels a cut with the axis it actually came from instead of
    re-deriving or hardcoding it. ``axis_unit`` is read from ``ds.units``
    for the resolved primary column rather than assumed — it happens to
    always be ``"deg"`` for both the historical and pole-figure pairs, but
    reading it keeps that an observed fact, not a hardcoded one (existing
    RSM datasets: byte-identical, since their 2Theta column's unit already
    is ``"deg"``). Works on ANY scattered cloud, gridded or not — unlike
    ``full_grids`` it never requires ``map_shape``, which is what makes it
    the right primitive for ``cut_segment`` (interpolated, no grid needed)
    and the true-polar sector/chi profiles (which only ever need the Q
    columns themselves).
    """
    if space not in SPACES:
        raise ValueError(f"space must be one of {SPACES}, got {space!r}")
    if space == "q":
        if "Qx" not in ds.labels:
            raise ValueError("dataset has no Qx/Qz columns -- Q-space cut unavailable")
        xs, ys = ds.column("Qx"), ds.column("Qz")
        x_name, y_name = "Qx", "Qz"
        axis_unit = "Ang^-1"
    else:
        x_name, y_name = resolve_angular_axes(ds)
        xs, ys = ds.column(x_name), ds.column(y_name)
        axis_unit = str(ds.units[list(ds.labels).index(x_name)])
    intensity = ds.column("Intensity")
    intensity_unit = ds.units[list(ds.labels).index("Intensity")]
    return xs, ys, intensity, axis_unit, intensity_unit, x_name, y_name


def cut_result(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    label: str,
    x_name: str,
    x_unit: str,
    unit: str | Sequence[str],
    ds: DataStruct,
    labels: Sequence[str] = ("Intensity",),
    parser_name: str = "line_cut",
    extra: dict[str, Any] | None = None,
) -> DataStruct:
    """Assemble the 1-D cut DataStruct (ascending x for the plot stage).

    ``y`` is 1-D for a single-channel cut — every ``linecut.py`` call site
    (H/V, segment, projection): they omit ``labels``/``parser_name`` and get
    the old hardcoded defaults (``labels=("Intensity",)``,
    ``parser_name="line_cut"``) back verbatim, so their behaviour is
    unchanged. ``y`` is 2-D ``(n_bins, n_channels)`` for a binned
    multi-column profile — sector/chi (``sectorcut.py``) and box
    (``boxcut.py``, item 3) pass ``column_stack([profile, counts])`` with
    ``labels=["Intensity", "N points"]`` and a per-column ``unit`` sequence
    (counts is unitless: ``""``).
    """
    order = np.argsort(x, kind="stable")
    x_sorted = np.asarray(x, dtype=float)[order]
    y_arr = np.asarray(y, dtype=float)
    y_sorted = y_arr[order] if y_arr.ndim == 1 else y_arr[order, :]
    units = (unit,) if isinstance(unit, str) else tuple(unit)
    metadata: dict[str, Any] = {
        "source": ds.metadata.get("source", ""),
        "parser_name": parser_name,
        "x_column_name": x_name,
        "x_column_unit": x_unit,
        "cut_label": label,
        "is2D": False,
        # A cut is an intensity profile.  "N points" is useful diagnostic
        # data, but plotting it by default can dominate the shared Y scale
        # (or vanish on a log scale because empty bins are zero), making the
        # newly landed profile appear blank.  Keep it available in Channels
        # while opening every cut on its scientific signal only.
        "default_value_channels": [0],
        **(extra or {}),
    }
    return DataStruct.create(
        x_sorted, y_sorted, labels=list(labels), units=list(units), metadata=metadata
    )


def wrap_mask(
    angles_deg: NDArray[np.float64], lo: float, hi: float
) -> tuple[NDArray[np.bool_], float, NDArray[np.float64]]:
    """Rebase-then-mask a periodic (mod-360) angular selection.

    Replaces MATLAB ``extract2DArcIntegral.m``'s three-branch sector mask
    (full-circle / ``lo < hi`` non-wrapping / ``lo >= hi`` wrapping) with one
    formula, correct in every case including full-circle and the +-180 deg
    seam::

        span    = ((hi - lo) mod 360) or 360    # 360 when hi == lo (mod 360)
        rebased = (angles_deg - lo) mod 360      # in [0, 360)
        mask    = rebased < span

    Verified equivalent to MATLAB's three branches on both a wrapping sector
    (``lo=170, hi=-170`` includes points at +-175 deg — MATLAB's
    ``phi>=lo | phi<hi`` branch) and a non-wrapping one (``lo=-170,
    hi=170`` excludes them — MATLAB's ``phi>=lo & phi<hi`` branch); see
    ``test_calc_sectorcut.py::test_wrap_equivalence_matches_matlab_branches``.

    Shared by three call sites so they cannot silently disagree at the wrap
    boundary: the sector mask (``sectorcut.sector_profile``), the azimuthal
    BINNING DOMAIN (``sectorcut.chi_profile`` bins ``rebased`` directly, not
    the raw angle, so x stays monotonic across the seam even for a wrapping
    sector), and the pole-figure periodic axis (``boxcut.box_cut``'s
    ``wrap`` field, item 3).

    Returns ``(mask, span, rebased)``. ``span`` is always in ``(0, 360]``.
    """
    span = ((hi - lo) % 360.0) or 360.0
    rebased = np.asarray((np.asarray(angles_deg, dtype=float) - lo) % 360.0, dtype=float)
    mask = np.asarray(rebased < span, dtype=bool)
    return mask, span, rebased

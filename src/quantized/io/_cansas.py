"""canSAS / NXcanSAS ``SASdata`` groups as DataStruct books.

A ``SASdata`` group is an NXdata group, but it does not use the plain NeXus
``@axes``; it uses canSAS attributes (NXcanSAS application definition,
https://manual.nexusformat.org/classes/applications/NXcanSAS.html):

* group ``@canSAS_class = "SASdata"``, ``@signal`` (``"I"``), ``@I_axes`` (one
  name per dimension of ``I``, e.g. ``"Q"`` or ``"Q,Q"``; older files and some
  writers use plain ``@axes``) and ``@Q_indices``;
* dataset ``I`` with ``@uncertainties`` naming ``Idev``; dataset ``Q`` with
  ``@resolutions`` naming ``Qdev`` (one column) or ``dQw,dQl`` (slit smearing),
  and optional ``Qmean`` / ``ShadowFactor``. Units: ``Q`` in 1/angstrom, 1/nm or
  1/m, ``I`` in 1/cm, 1/m, cm2/g, m2/g or arbitrary.

The standard does not fix the layout of a 2-D ``Q``; NCNR's reduction writes
``Q`` as ``(2, ny, nx)`` (component first, one Qx/Qy pair per pixel) and the
reader also takes ``(ny, nx, 2)`` and separate ``Qx`` / ``Qy`` datasets.

1-D: a table against ``Q`` (its unit), ``I`` first, with the error and the
resolution bound through ``error_roles`` the way the ``.ort`` / ``.refl``
readers do (``I`` is the default curve; everything else stays in the sheet).
``dQl`` / ``dQw`` are slit-smearing widths, not error bars: two plain columns.

2-D: the app's map contract. When Qx varies only along the columns and Qy only
along the rows (every pixel within ``REGULAR_TOL`` = half a pixel pitch of its
column / row mean) the map gets real Qx / Qy axes, ``map_grid = "native"``.
A curved or tilted Q grid is NOT given an invented regular axis: every pixel
keeps its own (Qx, Qy) as a scattered map (what the XRDML RSM importer
produces), regridded for display only.

Anything the group holds that is not imported is named in ``budget.notes``.
Pure layer.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io._array_books import (
    MAX_MAP_POINTS,
    grid_map_datastruct,
    table_datastruct,
)
from quantized.io._cansas_meta import entry_metadata, normalise_unit
from quantized.io._cansas_pixels import position_pixels
from quantized.io._hdf5_walk import (
    Budget,
    attr_str,
    attr_str_list,
    is_numeric_dataset,
    read_numeric,
    resolve_child,
)
from quantized.io._map_schema import map_datastruct

__all__ = ["REGULAR_TOL", "cansas_book", "is_cansas_group"]

#: A map axis is regular when no pixel's Q is further than this many pixel
#: pitches from its column's (Qx) / row's (Qy) mean: half a pitch keeps every
#: pixel's true Q inside its own cell of the axis (a 0.3-pitch tilt of a real
#: NG7 detector is below the pixel's own width).
REGULAR_TOL = 0.5

_Arr = NDArray[np.float64]


def is_cansas_group(group: Any) -> bool:
    """A SASdata group: ``canSAS_class`` says so, or it carries the canSAS
    ``I_axes`` / ``Q_indices`` attributes (groups need not be called sasdata)."""
    if attr_str(group, "canSAS_class").lower() == "sasdata":
        return True
    return "I_axes" in group.attrs or "Q_indices" in group.attrs


def _names(obj: Any, attr: str) -> list[str]:
    """Names in a list-valued attribute: bytes or str, an array of names or one
    comma/semicolon-separated string."""
    out: list[str] = []
    for item in attr_str_list(obj, attr):
        out.extend(p.strip() for p in re.split(r"[,;]", item) if p.strip())
    return out


def _unit(dset: Any) -> str:
    return normalise_unit(attr_str(dset, "units"))


def _child(h5py: Any, group: Any, name: str, budget: Budget) -> Any | None:
    child = resolve_child(h5py, group, name, follow_soft=True, budget=budget)
    return child if child is not None and is_numeric_dataset(h5py, child) else None


def _companions(
    h5py: Any, group: Any, dset: Any, attr: str, defaults: tuple[str, ...],
    budget: Budget, where: str,
) -> list[tuple[str, Any]]:
    """Datasets an attribute (``uncertainties`` / ``resolutions``) names; when
    the attribute is absent, the conventional names that exist. A named dataset
    that is missing is noted, never invented."""
    named = _names(dset, attr)
    out: list[tuple[str, Any]] = []
    for name in named or defaults:
        found = _child(h5py, group, name, budget)
        if found is not None:
            out.append((name, found))
        elif named:
            budget.notes.append(f"{where}: {attr} names {name!r}, which is not a numeric dataset.")
    return out


def cansas_book(h5py: Any, group: Any, path: str, budget: Budget) -> DataStruct:
    """One ``SASdata`` group as a table (1-D) or map (2-D). ``ValueError`` names
    what could not be read; the caller falls back to the plain NXdata path."""
    where = f"SASdata {path}"
    sig_name = attr_str(group, "signal") or "I"
    signal = _child(h5py, group, sig_name, budget)
    if signal is None:
        raise ValueError(f"{where}: signal {sig_name!r} is not a numeric dataset")
    if signal.ndim not in (1, 2):
        raise ValueError(f"{where}: signal {sig_name!r} is {signal.ndim}-D; only 1-D and 2-D")
    axes = _names(group, "I_axes") or _names(group, "axes")
    if axes and len(axes) != signal.ndim:
        raise ValueError(f"{where}: {len(axes)} axes named for a {signal.ndim}-D signal")
    leaf = path.rstrip("/").rsplit("/", 1)[-1]
    meta: dict[str, Any] = {
        **entry_metadata(h5py, group, budget),
        "parser_name": "import_hdf5",
        "nexus": True,
        "cansas": True,
        "nexus_signal": sig_name,
        "hdf5_path": path,
        "source_signal": sig_name,
    }
    stamp = attr_str(group, "timestamp")
    if stamp:
        meta["timestamp"] = stamp
    if signal.ndim == 1:
        meta["sheet_name"] = f"1-D, {signal.size} points ({leaf})"
        return _table(h5py, group, sig_name, signal, axes, budget, where, meta)
    ny, nx = signal.shape
    meta["sheet_name"] = f"2-D, {ny} x {nx} ({leaf})"
    if signal.size > MAX_MAP_POINTS:
        raise ValueError(f"{where}: {nx} x {ny} grid is over the {MAX_MAP_POINTS:,}-point limit")
    return _map(h5py, group, sig_name, signal, axes, budget, where, meta)


def _leftovers(
    h5py: Any, group: Any, claimed: set[str], shape: tuple[int, ...], budget: Budget, where: str,
) -> list[tuple[str, Any]]:
    """Datasets of ``shape`` nobody claimed (``Qmean``, ``ShadowFactor``): extra
    columns. Every other child is named in the notes."""
    extra: list[tuple[str, Any]] = []
    for name in group:
        if name in claimed:
            continue
        child = resolve_child(h5py, group, name, follow_soft=True, budget=budget)
        if not isinstance(child, h5py.Dataset):
            continue
        if is_numeric_dataset(h5py, child) and tuple(child.shape) == shape:
            extra.append((str(name), child))
        else:
            budget.notes.append(
                f"{where}: {name!r} (shape {tuple(child.shape)}) is not on the signal's grid; "
                "not imported."
            )
    return extra


def _table(
    h5py: Any, group: Any, sig_name: str, signal: Any, axes: list[str],
    budget: Budget, where: str, meta: dict[str, Any],
) -> DataStruct:
    n = int(signal.size)
    qname = axes[0] if axes and axes[0] not in (".", "") else "Q"
    qd = _child(h5py, group, qname, budget)
    if qd is None or qd.ndim != 1:
        raise ValueError(f"{where}: axis {qname!r} is not a 1-D numeric dataset")
    if qd.size != n:
        raise ValueError(f"{where}: axis {qname!r} has {qd.size} values for {n} points")
    q = read_numeric(qname, qd, budget)
    q_unit = _unit(qd)
    i_unit = _unit(signal)
    i_values = read_numeric(sig_name, signal, budget)
    columns: list[tuple[str, _Arr, str]] = [(sig_name, i_values, i_unit)]
    claimed = {sig_name, qname}
    unc = _companions(h5py, group, signal, "uncertainties", ("Idev",), budget, where)
    res = _companions(h5py, group, qd, "resolutions", ("Qdev", "dQl", "dQw"), budget, where)
    pos: dict[str, int] = {}
    claimed |= {nm for nm, _ in unc + res}
    for name, dset in [*unc, *res, *_leftovers(h5py, group, claimed, (n,), budget, where)]:
        if dset.shape != (n,):
            budget.notes.append(f"{where}: {name!r} does not match the {n} points; not imported.")
            continue
        columns.append((name, read_numeric(name, dset, budget), _unit(dset)))
        pos[name] = len(columns) - 1  # value-channel index: x lives in ``.time``
    roles: list[dict[str, Any]] = []
    error_channels: dict[int, int] = {}
    if unc and unc[0][0] in pos:
        name = unc[0][0]
        eu = columns[pos[name]][2]
        if eu in ("", i_unit):
            roles.append({"channel": pos[name], "target": 0, "axis": "y", "side": "both"})
            error_channels[0] = pos[name]
        else:
            budget.notes.append(
                f"{where}: {name!r} is in {eu!r}, not the signal's {i_unit!r}; kept as a column, "
                "not bound as its error."
            )
    # One resolution column is an x error; dQl/dQw (slit smearing) are not.
    if len(res) == 1 and res[0][0] in pos and columns[pos[res[0][0]]][2] in ("", q_unit):
        roles.append({"channel": pos[res[0][0]], "target": -1, "axis": "x", "side": "both"})
    out = {**meta, "default_value_channels": [0], "nexus_axes": [qname]}
    if error_channels:
        out["error_channels"] = error_channels
    if roles:
        out["error_roles"] = roles
    return table_datastruct(columns, x=q, x_name=qname, x_unit=q_unit, metadata=out)


def _q_components(
    h5py: Any, group: Any, axes: list[str], shape: tuple[int, ...], budget: Budget, where: str,
) -> tuple[_Arr, _Arr, str, str, set[str], Any | None]:
    """``(qx, qy, qx unit, qy unit, claimed names, the Q dataset)``: per-pixel
    ``(ny, nx)`` arrays from ``Q`` as ``(2, ny, nx)`` / ``(ny, nx, 2)`` or from
    separate ``Qx`` / ``Qy`` (per-pixel, or 1-D axes)."""
    ny, nx = shape
    qname = axes[0] if axes and axes[0] not in (".", "") else "Q"
    qd = _child(h5py, group, qname, budget)
    if qd is not None:
        full = tuple(qd.shape)
        if full == (2, ny, nx) or full == (ny, nx, 2):
            arr = read_numeric(qname, qd, budget)
            both = (arr[0], arr[1]) if full[0] == 2 else (arr[..., 0], arr[..., 1])
            return both[0], both[1], _unit(qd), _unit(qd), {qname}, qd
        raise ValueError(
            f"{where}: {qname!r} has shape {full}; need (2, {ny}, {nx}) or ({ny}, {nx}, 2)"
        )
    xd, yd = _child(h5py, group, "Qx", budget), _child(h5py, group, "Qy", budget)
    if xd is None or yd is None:
        raise ValueError(f"{where}: no Q (2, ny, nx) and no Qx / Qy datasets")
    qx, qy = read_numeric("Qx", xd, budget), read_numeric("Qy", yd, budget)
    if qx.shape == (ny, nx) and qy.shape == (ny, nx):
        return qx, qy, _unit(xd), _unit(yd), {"Qx", "Qy"}, None
    if qx.shape == (nx,) and qy.shape == (ny,):
        gx, gy = np.meshgrid(qx, qy, indexing="xy")
        return gx, gy, _unit(xd), _unit(yd), {"Qx", "Qy"}, None
    raise ValueError(f"{where}: Qx {qx.shape} / Qy {qy.shape} do not fit the {ny} x {nx} signal")


def _axis_worst(mean: _Arr, dev: _Arr) -> float:
    """Worst deviation of ``dev`` in pixel pitches of ``mean`` as an axis
    (``inf`` when ``mean`` is not a strictly monotonic axis)."""
    if mean.size < 2 or not np.isfinite(mean).all():
        return float("inf")
    step = np.diff(mean)
    if not (np.all(step > 0) or np.all(step < 0)):
        return float("inf")
    return float(dev.max() / np.median(np.abs(step)))


def regular_axes(qx: _Arr, qy: _Arr) -> tuple[_Arr | None, _Arr | None, float, bool]:
    """``(x axis, y axis, worst deviation, transposed)`` for the better of the
    two orientations (Qx along the columns, or along the rows when
    ``transposed``). The axes are ``None`` unless Qx varies only along one grid
    direction and Qy only along the other, to within ``REGULAR_TOL`` pixel
    pitches; the deviation is returned either way (for the notes)."""
    best: tuple[_Arr | None, _Arr | None, float, bool] = (None, None, float("inf"), False)
    for flip in (False, True):
        a, b = (qx.T, qy.T) if flip else (qx, qy)
        xs = np.asarray(a.mean(axis=0), dtype=float)
        ys = np.asarray(b.mean(axis=1), dtype=float)
        worst = max(
            _axis_worst(xs, np.abs(a - xs[None, :])), _axis_worst(ys, np.abs(b - ys[:, None]))
        )
        if worst < best[2]:
            best = (xs, ys, worst, flip)
    if best[2] > REGULAR_TOL:
        return None, None, best[2], best[3]
    return best


def _map(
    h5py: Any, group: Any, sig_name: str, signal: Any, axes: list[str],
    budget: Budget, where: str, meta: dict[str, Any],
) -> DataStruct:
    shape = (int(signal.shape[0]), int(signal.shape[1]))
    if axes and any(a not in ("Q", "Qx", "Qy", ".", "") and _child(h5py, group, a, budget) is None
                    for a in axes):
        raise ValueError(f"{where}: axes {axes} are not a Q grid")
    qx, qy, ux, uy, claimed, qd = _q_components(h5py, group, axes, shape, budget, where)
    z = read_numeric(sig_name, signal, budget)
    claimed |= {sig_name}
    extras: list[tuple[str, _Arr, str]] = []
    pairs = _companions(h5py, group, signal, "uncertainties", ("Idev",), budget, where)
    if qd is not None:
        pairs += _companions(h5py, group, qd, "resolutions", ("Qdev",), budget, where)
    claimed |= {n for n, _ in pairs}
    for name, dset in [*pairs, *_leftovers(h5py, group, claimed, shape, budget, where)]:
        arr = read_numeric(name, dset, budget)
        if arr.shape == shape:
            extras.append((name, arr, _unit(dset)))
        elif arr.shape in ((2, *shape), (*shape, 2)):
            comp = (arr[0], arr[1]) if arr.shape[0] == 2 else (arr[..., 0], arr[..., 1])
            stem = "Qxdev Qydev".split() if name == "Qdev" else [f"{name} x", f"{name} y"]
            extras += [(stem[k], comp[k], _unit(dset)) for k in (0, 1)]
        else:
            budget.notes.append(f"{where}: {name!r} {arr.shape} is not on the grid; not imported.")
    placed = position_pixels(where, qx, qy, z, extras)
    qx, qy, z, extras = placed.qx, placed.qy, placed.z, placed.extras
    if placed.note:
        budget.notes.append(placed.note)
        meta = {
            **meta,
            "q_unpositioned_pixels": placed.count,
            "q_unpositioned_with_counts": placed.with_counts,
        }
    ny, nx = z.shape
    if placed.count and not placed.blanked:  # name the sheet by what it now holds
        leaf = str(meta["hdf5_path"]).rstrip("/").rsplit("/", 1)[-1]
        meta = {**meta, "sheet_name": f"2-D, {ny} x {nx} ({leaf})"}
    if placed.blanked:  # blank Q cannot be judged: scattered, per pixel
        xs, ys, dev, flip = None, None, float("nan"), False
    else:
        xs, ys, dev, flip = regular_axes(qx, qy)
    meta = {**meta, "nexus_axes": axes or ["Q", "Q"], "x_column_name": "Qx", "x_column_unit": ux}
    if xs is not None and ys is not None:
        if flip:
            z, extras = z.T, [(n, a.T, u) for n, a, u in extras]
        meta.update(q_grid="regular", q_grid_max_deviation_pixels=round(dev, 4))
        budget.notes.append(
            f"{where}: Qx / Qy axes are each column's / row's mean Q; pixel positions are up to "
            f"{dev:.2f} pixel from the axis shown (limit {REGULAR_TOL})."
        )
        if flip:
            meta["q_grid_transposed"] = True
        ds = grid_map_datastruct(
            z, xs, ys, x_label="Qx", x_unit=ux, y_label="Qy", y_unit=uy,
            z_unit=_unit(signal), metadata=meta,
        )
        if not extras:
            return ds
        cols = np.column_stack([ds.values, *[a.reshape(-1) for _, a, _ in extras]])
        return DataStruct.create(
            ds.time, cols,
            labels=[*ds.labels, *[n for n, _, _ in extras]],
            units=[*ds.units, *[u for _, _, u in extras]],
            metadata=dict(ds.metadata),
        )
    if not placed.blanked:
        shown = (
            "no consistent axis" if not np.isfinite(dev) else f"{dev:.2f} pixel pitches off an axis"
        )
        budget.notes.append(
            f"{where}: Q grid is curved or tilted ({shown}; limit {REGULAR_TOL}), so no regular "
            "axis is invented: each pixel keeps its own Qx, Qy "
            "(scattered map, regridded for display)."
        )
    meta.update(q_grid="per-pixel", is2D=True, map_shape=[ny, nx], map_mask_gaps=True)
    if np.isfinite(dev):
        meta["q_grid_max_deviation_pixels"] = round(dev, 3)
    rows = np.column_stack([qx.ravel(), qy.ravel(), z.ravel(), *[a.ravel() for _, a, _ in extras]])
    return map_datastruct(
        rows,
        ["Qx", "Qy", "Intensity", *[n for n, _, _ in extras]],
        [ux, uy, _unit(signal), *[u for _, _, u in extras]],
        meta,
        x_channel="Qx",
    )

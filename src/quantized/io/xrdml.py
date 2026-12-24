"""PANalytical XRDML parser. Port of MATLAB parser.importXRDML.

**1D scans** (the common case): x = 2theta reconstructed by
``linspace(start, end, N)`` -- or, when 2theta is held fixed (rocking curve,
phi scan), the swept Omega/Chi/Phi/Psi motor; intensity = counts, optionally divided by
``commonCountingTime`` to cps (the default). Multi-scan files concatenate
Completed scans in appendNumber order. Returns ``[Intensity]`` vs 2theta.

**2D area-detector (RSM)** — three layouts, detected automatically and all
returned as a *scattered* multi-column DataStruct (``[2Theta, <axis1>,
Intensity]`` + ``[Qx, Qz]`` when the secondary axis is Omega and a wavelength
is present) so the 2-D map viewer (``calc/map``) can render any of them.
``metadata.is2D`` / ``map_shape`` record the ``(N_frames, M_pixels)`` index
grid; ``metadata.mesh_kind`` records the layout:

- ``"mesh"`` — the classic scanning-line RSM (schema 1.3): every scan shares
  one 2theta range while a secondary motor (Omega / Chi / Phi) is fixed per
  scan and steps between scans. (This is the only layout the MATLAB reference
  detects; its output is byte-compatible here.)
- ``"snapshot"`` — PIXcel3D-style area snapshots (schema 2.x, e.g. "Scanning
  snapshot equatorial"): the secondary motor is fixed per scan, but the
  2theta window ALSO moves scan-to-scan, so there is no shared 2theta vector
  — each frame contributes its own 2theta pixels at its omega.
- ``"coupled"`` — schema-1.0-era RSMs: each scan is a coupled Omega-2Theta
  sweep (omega varies WITHIN the scan) at a stepped omega offset; the point
  cloud is a sheared mesh.
- ``"pole"`` — pole figures (gap #46 residual): fixed 2Theta (one Bragg
  reflection), Phi swept WITHIN every scan (azimuthal), a tilt axis ("Psi"
  or "Chi", normalized to "Psi" in the output) stepped ACROSS scans. Not a
  reciprocal-space map (no Qx/Qz); ``labels`` is ``[Phi, Psi, Intensity]``
  and 2Theta is scalar metadata (``two_theta_deg``), not a column.
"""

from __future__ import annotations

import warnings
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.qspace import compute_qspace
from quantized.datastruct import DataStruct
from quantized.io._map_schema import map_datastruct
from quantized.io._safe_xml import parse_untrusted_xml
from quantized.io._xrdml_instrument import instrument_meta, per_point_attenuation
from quantized.io._xrdml_kind import is_reflectivity_scan
from quantized.io._xrdml_scan import (
    _apply_intensity,
    _build_2d_cloud,
    _build_pole,
    _classify_cloud,
    _classify_pole,
    _Scan,
)
from quantized.io._xrdml_xml import (
    _attenuation_factors,
    _attenuator_meta,
    _axis_positions,
    _find_all,
    _find_first,
    _float_list,
    _ka2_meta,
    _text_float,
    _tube_meta,
    _wavelength,
)

__all__ = ["import_xrdml"]

# "Psi" is captured here (not just in _xrdml_scan's cloud-only tuple) so a
# pole-figure tilt axis using that naming shows up in each scan's sec_ranges
# for _classify_pole to see -- see the mesh_kind="pole" note above.
_SECONDARY_AXES = ("Omega", "Chi", "Phi", "Psi")


def import_xrdml(filepath: str | Path, *, intensity: str = "cps") -> DataStruct:
    """Import a PANalytical ``.xrdml`` (1D scan or 2D RSM mesh). Default = cps."""
    if intensity not in ("cps", "counts"):
        raise ValueError(f'intensity must be "cps" or "counts", got "{intensity}"')
    path = Path(filepath)
    text = path.read_text(encoding="latin-1")
    # Strip a UTF-8 BOM: Windows instrument software emits one, and decoded
    # as latin-1 it becomes "ï»¿" — an invalid token to the XML parser.
    if text.startswith("\xef\xbb\xbf"):
        text = text[3:]
    # Refuses any DTD (XXE / entity expansion) and turns a ParseError into a
    # clean ValueError naming the file.
    root = parse_untrusted_xml(text, path.name, kind="XRDML")

    scans_xml = _find_all(root, "scan")
    if not scans_xml:
        raise ValueError(f"no <scan> element in {path.name}")
    # appendNumber is usually an int but some exporters write "1.0"; float()
    # accepts both and preserves ordering (int() raised on float strings).
    scans_xml.sort(key=lambda s: float(s.get("appendNumber", "1")))

    wavelength = _wavelength(root)
    att_factor, att_material, att_level = _attenuator_meta(root)
    n_att_corrected = 0
    counting_time = float("nan")
    counting_times_all: list[float] = []
    intensity_tag = "counts"
    sec_name: str | None = None
    collected: list[_Scan] = []

    for scan in scans_xml:
        status = scan.get("status")
        if status is not None and status.lower() != "completed":
            continue
        dp = _find_first(scan, "dataPoints")
        if dp is None:
            continue

        ct = _text_float(_find_first(dp, "commonCountingTime"))
        if not np.isnan(ct):
            counting_times_all.append(ct)
            if np.isnan(counting_time):
                counting_time = ct

        counts_elem = _find_first(dp, "counts")
        if counts_elem is None:
            counts_elem = _find_first(dp, "intensities")
            if counts_elem is not None:
                intensity_tag = "intensities"
        if counts_elem is None or counts_elem.text is None:
            continue
        counts = np.asarray(_float_list(counts_elem, counts_elem.text), dtype=float)
        if counts.size < 1:
            continue

        # Beam-attenuation correction: per-pixel factors (>1) restore the true
        # intensity where the attenuator was engaged -- for raw schema-2.x
        # <counts> only. Schema-1.x <intensities> are already corrected
        # (xrayutilities and refnx multiply only <counts>); MATLAB importXRDML
        # multiplied both, a divergence its <counts> golden does not cover.
        baf = _attenuation_factors(dp) if counts_elem.tag.endswith("counts") else None
        scan_att: NDArray[np.float64] | None = None
        if baf is not None:
            scan_att = baf if baf.size == counts.size else np.full(counts.size, float(baf[0]))
        if baf is not None:
            if baf.size == counts.size:
                if bool(np.any(np.abs(baf - 1.0) > 1e-6)):
                    n_att_corrected += 1
                counts = np.asarray(counts * baf, dtype=float)
            elif baf.size == 1 and abs(float(baf[0]) - 1.0) > 1e-6:
                n_att_corrected += 1
                counts = np.asarray(counts * float(baf[0]), dtype=float)

        if baf is not None and baf.size not in (1, counts.size):
            raise ValueError(
                f"XRDML <beamAttenuationFactors> has {baf.size} values for "
                f"{counts.size} counts: {path.name}"
            )

        # <intensities unit="cps"> are already rates. Only "counts" output needs
        # this scan's counting time; cps output keeps them as they are.
        is_rate = counts_elem.get("unit") == "cps"
        if is_rate and intensity == "counts":
            if not (np.isfinite(ct) and ct > 0):
                raise ValueError(f"XRDML cps intensities without a counting time: {path.name}")
            counts = np.asarray(counts * ct, dtype=float)

        tt_range, tt_list = _axis_positions(dp, "2Theta")
        if tt_range is None:
            continue

        # Secondary axes: record every present Omega/Chi/Phi range for the 2-D
        # classification. sec_name keeps the MATLAB-compatible behaviour
        # (first axis found fixed within a scan) for the classic-mesh path.
        sec_ranges: dict[str, tuple[float, float]] = {}
        lists = {"2Theta": tt_list}
        for axis in _SECONDARY_AXES:
            rng, lists[axis] = _axis_positions(dp, axis)
            if rng is not None:
                sec_ranges[axis] = rng
        for axis, lst in lists.items():
            if lst is not None and lst.size != counts.size:
                raise ValueError(
                    f"XRDML {axis} listPositions has {lst.size} values for "
                    f"{counts.size} counts: {path.name}"
                )
        if sec_name is None:
            for axis in _SECONDARY_AXES:
                rng2 = sec_ranges.get(axis)
                if rng2 is not None and rng2[0] == rng2[1]:
                    sec_name = axis
                    break
        sec_value = float("nan")
        if sec_name is not None:
            rng3 = sec_ranges.get(sec_name)
            if rng3 is not None and rng3[0] == rng3[1]:
                sec_value = rng3[0]

        new_scan = _Scan(tt_range, tt_list, counts, sec_value, sec_ranges)
        new_scan.is_rate = is_rate
        new_scan.sec_lists = {a: v for a, v in lists.items() if a != "2Theta" and v is not None}
        if scan_att is not None and scan_att.size == counts.size:
            new_scan.att = scan_att
        collected.append(new_scan)

    if not collected:
        raise ValueError(f"no Completed scan data in {path.name}")

    if intensity == "cps" and any(s.is_rate for s in collected):
        if all(s.is_rate for s in collected):
            intensity = "rate"  # nothing to divide, with or without a counting time
        elif np.isfinite(counting_time) and counting_time > 0:
            for s in collected:  # beside counts scans: the division below restores them
                if s.is_rate:
                    s.counts = np.asarray(s.counts * counting_time, dtype=float)
        else:
            raise ValueError(
                f"XRDML mixes cps and counts scans without a counting time: {path.name}"
            )

    # Mixed counting times: cps uses the first scan's value (matches MATLAB), so
    # frames measured at other counting times are scaled incorrectly. Warn, as
    # MATLAB's parser:importXRDML:mixedCountingTimes does.
    if intensity == "cps":
        unique_ct = sorted({round(c, 12) for c in counting_times_all})
        if len(unique_ct) > 1:
            ct_str = ", ".join(f"{c:g}" for c in unique_ct)
            warnings.warn(
                f"Multi-range file has inconsistent counting times across scans "
                f"({ct_str} s). cps normalisation uses the first value "
                f"({counting_time:g} s); intensities from other ranges will be "
                f"incorrectly scaled.",
                stacklevel=2,
            )

    att: dict[str, Any] = {
        "attenuator_factor": float(att_factor) if np.isfinite(att_factor) else None,
        "attenuator_material": att_material,
        "attenuator_activate_level": float(att_level) if np.isfinite(att_level) else None,
        "n_scans_att_corrected": n_att_corrected,
        **_tube_meta(root),
        **_ka2_meta(root),
    }
    pole = _classify_pole(collected)
    if pole is not None:
        tilt_axis, two_theta_deg = pole
        return _build_pole(collected, tilt_axis, two_theta_deg, path, intensity,
                           counting_time, intensity_tag, att)
    map_att = {**att, **instrument_meta(root)}  # detector / slits: maps only
    if _is_2d(collected, sec_name):
        assert sec_name is not None  # guaranteed by _is_2d
        if len({s.counts.size for s in collected}) > 1:
            # Ragged lines have no shared 2theta grid; padding them would invent data.
            return _build_2d_cloud(collected, sec_name, "mesh", path, intensity,
                                   counting_time, wavelength, intensity_tag, map_att)
        return _build_2d(collected, sec_name, path, intensity, counting_time,
                         wavelength, intensity_tag, map_att)
    cloud = _classify_cloud(collected)
    if cloud is not None:
        cloud_axis, mesh_kind = cloud
        return _build_2d_cloud(collected, cloud_axis, mesh_kind, path, intensity,
                               counting_time, wavelength, intensity_tag, map_att)
    tt_max = max(max(s.tt_range) for s in collected)
    if is_reflectivity_scan(root, tt_max):
        att = {**att, "scan_kind": "reflectivity"}
    return _build_1d(collected, path, intensity, counting_time, wavelength, intensity_tag, att)


def _is_2d(scans: list[_Scan], sec_name: str | None) -> bool:
    """True for an RSM mesh: shared 2theta range + a varying secondary motor."""
    if len(scans) <= 1 or sec_name is None:
        return False
    s0, e0 = scans[0].tt_range
    tt_same = all(
        abs(s.tt_range[0] - s0) < 1e-4 and abs(s.tt_range[1] - e0) < 1e-4 for s in scans
    )
    sec_vals = [s.sec_value for s in scans]
    if any(np.isnan(v) for v in sec_vals):
        return False
    sec_varies = (max(sec_vals) - min(sec_vals)) > 1e-6
    return tt_same and sec_varies


def _swept_axis_1d(scans: list[_Scan]) -> str | None:
    """The abscissa of a 1-D scan when 2Theta is held FIXED in every scan.

    A rocking curve (``scanAxis="Omega"``) or a phi scan parks 2Theta at one
    commonPosition and sweeps another motor; x must be that motor, or every
    point lands on the same 2Theta. Returns the first secondary axis that
    sweeps within every scan, else ``None`` (x stays 2Theta).
    """
    if any(s.tt_range[0] != s.tt_range[1] for s in scans):
        return None
    for axis in _SECONDARY_AXES:
        ranges = [s.sec_ranges.get(axis) for s in scans]
        if all(r is not None and r[0] != r[1] for r in ranges):
            return axis
    return None


def _build_1d(
    scans: list[_Scan],
    path: Path,
    intensity: str,
    counting_time: float,
    wavelength: float,
    intensity_tag: str,
    att: dict[str, Any],
) -> DataStruct:
    """Concatenate Completed scans into a single x/Intensity trace (x = 2theta
    unless 2theta is fixed -- see ``_swept_axis_1d``; golden-frozen)."""
    swept = _swept_axis_1d(scans)
    x_parts: list[NDArray[np.float64]] = []
    counts_parts: list[NDArray[np.float64]] = []
    for s in scans:
        x_parts.append(s.two_theta() if swept is None else s.axis_vector(swept))
        counts_parts.append(s.counts)
    x = np.concatenate(x_parts)
    counts = np.concatenate(counts_parts)

    values, unit = _apply_intensity(counts, intensity, counting_time)
    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_xrdml",
        "x_column_name": "2-Theta" if swept is None else swept,
        "x_column_unit": "deg",
        "num_points": int(x.size),
        "counting_time": counting_time,
        "intensity_tag": intensity_tag,
        "is2D": False,
        "wavelength_a": float(wavelength) if np.isfinite(wavelength) else None,
    }
    if any(s.att is not None and bool(np.any(np.abs(s.att - 1.0) > 1e-6)) for s in scans):
        # Counts above are already counts x this factor; Combine scans needs it for the error.
        metadata["attenuation_factors"] = np.concatenate(
            [np.ones(s.counts.size) if s.att is None else s.att for s in scans]
        ).tolist()
    if swept is not None:
        metadata["two_theta_deg"] = float(scans[0].tt_range[0])
        # 2theta is parked: a rocking / phi / chi scan, not a 2theta pattern -- its x is
        # not a diffraction angle (no K-alpha doublet, no d-spacing from x)
        metadata["scan_kind"] = "rocking"
    metadata.update(att)
    return DataStruct.create(
        x, values, labels=["Intensity"], units=[unit], metadata=metadata
    )


def _build_2d(
    scans: list[_Scan],
    sec_name: str,
    path: Path,
    intensity: str,
    counting_time: float,
    wavelength: float,
    intensity_tag: str,
    att: dict[str, Any],
) -> DataStruct:
    """Assemble an RSM mesh and flatten to a scattered multi-column DataStruct."""
    order = sorted(range(len(scans)), key=lambda i: scans[i].sec_value)
    sec_sorted = np.asarray([scans[i].sec_value for i in order], dtype=float)
    n_pix = scans[order[0]].counts.size

    first = scans[order[0]]
    if first.tt_list is not None and first.tt_list.size == n_pix:
        two_theta_vec = first.tt_list
    else:
        two_theta_vec = np.linspace(first.tt_range[0], first.tt_range[1], n_pix)

    intensity_map = np.vstack([scans[i].counts for i in order])

    map_values, unit = _apply_intensity(intensity_map, intensity, counting_time)

    # Scattered flatten: row-major over (frame, pixel) -> N*M rows.
    omega_grid, tt_grid = np.meshgrid(sec_sorted, two_theta_vec, indexing="ij")
    columns = [tt_grid.ravel(), omega_grid.ravel(), map_values.ravel()]
    labels = ["2Theta", sec_name, "Intensity"]
    units = ["deg", "deg", unit]

    # Reciprocal space: only meaningful (coplanar) when the secondary axis is Omega.
    if sec_name == "Omega" and np.isfinite(wavelength) and wavelength > 0:
        qx, qz = compute_qspace(two_theta_vec[None, :], sec_sorted[:, None], wavelength)
        columns += [qx.ravel(), qz.ravel()]
        labels += ["Qx", "Qz"]
        units += ["Ang^-1", "Ang^-1"]

    values = np.column_stack(columns)
    n_frames, n_pixels = intensity_map.shape
    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_xrdml",
        "x_column_name": "2-Theta",
        "x_column_unit": "deg",
        "num_points": int(values.shape[0]),
        "counting_time": counting_time,
        "intensity_tag": intensity_tag,
        "is2D": True,
        "mesh_kind": "mesh",
        "map_shape": [int(n_frames), int(n_pixels)],
        "axis1_name": sec_name,
        "axis2_name": "2Theta",
        "wavelength_a": float(wavelength) if np.isfinite(wavelength) else None,
    }
    metadata.update(att)
    pa = per_point_attenuation([scans[i].att for i in order], [scans[i].counts.size for i in order])
    if pa is not None:
        metadata["attenuation_factors"] = pa  # counts above are already counts x this
    return map_datastruct(values, labels, units, metadata, x_channel="2Theta")


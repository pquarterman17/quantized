"""Route-level guard: a malformed ``dataset`` is a 422, never a 500.

The 2026-07-19 bug-hunt round confirmed (against the real app, via
TestClient) that a non-numeric ``dataset.time``/``values`` escaped as an
unhandled HTTP 500 from every route that builds a ``DataStruct``. Those routes
catch ``(ValueError, KeyError, IndexError)`` but ``np.asarray(..., dtype=float)``
raises ``TypeError`` on a nested dict, and each route types the field as
``dict[str, Any]`` so pydantic lets it through.

The fix lives in ``DataStruct.create``. These tests exist to prove the fix
covers the ROUTES (not just the constructor) and to catch a future route that
re-opens the hole by building its arrays some other way.

ROBUSTNESS #9 (2026-08-01): the swept-route list is no longer trusted to a
hand-maintained CASES list alone — ``test_sweep_covers_every_dataset_route``
walks the app's OpenAPI schema (public contract, no FastAPI internals) for
every POST route whose request body transitively contains a dataset-named
property, and fails in BOTH directions: a new dataset route missing from the
sweep, or a CASES/EXEMPT entry gone stale. Bodies stay hand-written on
purpose: the paired good-dataset half below proves each body is otherwise
valid, so the BAD probe's 422 is attributable to the dataset field — an
auto-generated body that trips a sibling field's validation would return a
vacuous 422 and silently stop testing this class. (When first enumerated,
the hand list covered 3 of 18 dataset-bearing routes.)
"""

from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _refl_map_sim import simulate
from fixtures.synthetic_rsm import make_synthetic_rsm
from quantized.app import app
from quantized.io.xrdml import import_xrdml

client = TestClient(app, raise_server_exceptions=False)

BAD_DATASET = {
    "time": {"not": "an array"},
    "values": [[1.0, 2.0], [3.0, 4.0]],
    "labels": ["a", "b"],
    "units": ["", ""],
    "metadata": {},
}

GOOD_DATASET = {
    "time": [0.0, 1.0],
    "values": [[1.0, 2.0], [3.0, 4.0]],
    "labels": ["a", "b"],
    "units": ["", ""],
    "metadata": {},
}

# A core-level shape (a peak on a step, strictly positive monotone x) that
# /api/baseline/shirley converges on and /xrdlowangle accepts.
_SX = np.linspace(20.0, 40.0, 41)
_SP = np.exp(-(((_SX - 30.0) / 2.0) ** 2))
SPECTRUM_GOOD = {
    "time": _SX.tolist(),
    "values": [[float(v)] for v in 10 + 200 * _SP + 50 * (1 - np.cumsum(_SP) / _SP.sum())],
    "labels": ["a"],
    "units": [""],
    "metadata": {},
}

# /api/fitting/compare-datasets F-tests shared-vs-separate fits, so its good
# half needs more points per series than the separate model's parameters.
COMPARE_GOOD = {
    "time": [0.0, 1.0, 2.0, 3.0, 4.0],
    "values": [[1.0], [3.1], [4.9], [7.2], [8.8]],
    "labels": ["a"],
    "units": [""],
    "metadata": {},
}

# /api/plot/map regrids scattered (x, y, z) channels — its good half needs a
# non-degenerate 2-D point cloud (a 2x2 grid on the unit square), not the
# generic two-column dataset.
# A 5 x 5 grid with one interior peak (the map-analysis routes need a real map).
_PX, _PY = [float(i) for i in range(5)] * 5, [float(j) for j in range(5) for _ in range(5)]
PEAK_MAP_GOOD = {
    "time": _PX,
    "values": [[x, y, 10.0 - (x - 2) ** 2 - (y - 2) ** 2] for x, y in zip(_PX, _PY, strict=True)],
    "labels": ["x", "y", "z"],
    "units": ["", "", ""],
    "metadata": {},
}

MAP_GOOD = {
    "time": [0.0, 1.0, 2.0, 3.0],
    "values": [[0.0, 0.0, 1.0], [1.0, 0.0, 2.0], [0.0, 1.0, 3.0], [1.0, 1.0, 4.0]],
    "labels": ["x", "y", "z"],
    "units": ["", "", ""],
    "metadata": {},
}


def _rsm_good() -> dict[str, Any]:
    """A minimal valid 2-D RSM dataset per ``calc.rsm_analyze
    .rsm_grids_from_datastruct``'s contract: ``is2D`` + ``map_shape``
    metadata, ``2Theta`` varying along columns, ``Omega`` along rows, and an
    ``Intensity`` channel carrying one Gaussian peak (so peak-based routes
    have something to find)."""
    n = m = 8
    tth = np.tile(np.linspace(20.0, 21.0, m), n)
    om = np.repeat(np.linspace(9.5, 10.5, n), m)
    inten = np.exp(-(((tth - 20.5) / 0.2) ** 2 + ((om - 10.0) / 0.2) ** 2))
    return {
        "time": list(range(n * m)),
        "values": np.column_stack([om, tth, inten]).tolist(),
        "labels": ["Omega", "2Theta", "Intensity"],
        "units": ["deg", "deg", "counts"],
        "metadata": {"is2D": True, "map_shape": [n, m], "axis1_name": "Omega"},
    }


RSM_GOOD = _rsm_good()


def _rsm_q_good() -> dict[str, Any]:
    """A minimal valid Q-space RSM dataset (Qx/Qz present) for the sector/
    chi-profile routes, which require reciprocal-space columns RSM_GOOD
    doesn't carry -- built via the same synthetic-RSM generator the
    sectorcut tests use, not a hand-rolled dict."""
    ds, _peaks = make_synthetic_rsm(n=8, m=8)
    return ds.to_dict()


RSM_Q_GOOD = _rsm_q_good()


def _refl_map_good() -> dict[str, Any]:
    """A short low-angle detector map: /api/refl-map/extract needs a ridge to follow."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "map.xrdml"
        simulate(path, 1, omega=np.arange(0.3, 0.8, 0.02))
        return import_xrdml(path).to_dict()


REFL_MAP_GOOD = _refl_map_good()


def _global_fit_body(ds: dict[str, Any]) -> dict[str, Any]:
    """/api/fitting/global takes (x, y) series, not DataStructs: plant the
    dataset's time as x and its first channel as y, so a malformed ``time``
    reaches the series' x field exactly as a malformed dataset would."""
    vals = ds["values"]
    return {"model": "Linear", "datasets": [{"x": ds["time"], "y": [r[0] for r in vals]}] * 2}


def _compare_body(ds: dict[str, Any]) -> dict[str, Any]:
    """/api/fitting/compare-datasets takes the global-fit body; the constraint
    (slope shared by both series) is the hypothesis under test."""
    return {**_global_fit_body(ds), "constraints": [{"param_name": "m", "datasets": [0, 1]}]}


# (route, body-builder, good-payload) triples. The builder plants the given
# dataset dict wherever the route's schema carries it (top level, nested item
# list, or a nested figure payload); the third element is the dataset the
# sanity half sends — GOOD_DATASET unless the route demands a richer shape.
CASES = [
    (
        "/api/fitting/posterior",
        lambda ds: {"model": "Linear", "p0": [1.0, 0.0], "num_steps": 100, "burn_in": 10,
                    "dataset": ds, "x_channel": -1, "y_channel": 0, "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/fitting/posterior/job",
        lambda ds: {"model": "Linear", "p0": [1.0, 0.0], "num_steps": 100, "burn_in": 10,
                    "dataset": ds, "x_channel": -1, "y_channel": 0, "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/fitting/fit",
        lambda ds: {"model": "Linear", "dataset": ds, "x_channel": -1, "y_channel": 0,
                    "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/peaks/fit",
        lambda ds: {"x_lo": 0.0, "x_hi": 4.0, "seed_center": 2.0, "dataset": ds,
                    "x_channel": -1, "y_channel": 0, "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/fitting/autoguess",
        lambda ds: {"model": "Linear", "dataset": ds, "x_channel": -1, "y_channel": 0,
                    "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/fitting/equation/fit",
        lambda ds: {"equation": "a*x+b", "dataset": ds, "x_channel": -1, "y_channel": 0,
                    "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/peaks/find",
        lambda ds: {"dataset": ds, "x_channel": -1, "y_channel": 0, "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    (
        "/api/peaks/find-xrd",
        lambda ds: {"dataset": ds, "x_channel": -1, "y_channel": 0, "rows": [[0, 5]]},
        COMPARE_GOOD,
    ),
    *[
        (path, lambda ds, extra=extra: {"dataset": ds, "x_channel": -1, "y_channel": 0,
                                         "rows": [[0, 5]], **extra}, COMPARE_GOOD)
        for path, extra in (
            ("/api/baseline/estimate", {}),
            ("/api/baseline/anchor", {"anchors": [[0.0, 1.0], [4.0, 2.0]]}),
            ("/api/baseline/region", {"x_min": 0.0, "x_max": 4.0}),
            ("/api/peaks/fit-multi", {"peaks": [{"center": 2.0, "fwhm": 1.0, "height": 1.0}]}),
            ("/api/stats/regression", {}),
        )
    ],
    *[
        (path, lambda ds: {"dataset": ds, "x_channel": -1, "y_channel": 0, "rows": [[0, 41]]},
         SPECTRUM_GOOD)
        for path in ("/api/baseline/shirley", "/api/baseline/xrdlowangle")
    ],
    *[
        (path, lambda ds: {"dataset": ds, "y_channel": 0, "rows": [[0, 5]]}, COMPARE_GOOD)
        for path in ("/api/baseline/als", "/api/baseline/rollingball", "/api/baseline/modpoly")
    ],
    ("/api/stats/descriptive", lambda ds: {"dataset": ds, "x_channel": 0, "rows": [[0, 5]]},
     COMPARE_GOOD),
    ("/api/plot/series", lambda ds: {"dataset": ds, "x_key": 0, "y_keys": [1]}, GOOD_DATASET),
    (
        "/api/plot/map",
        lambda ds: {"dataset": ds, "x_key": 0, "y_key": 1, "z_key": 2},
        MAP_GOOD,
    ),
    ("/api/export/figure", lambda ds: {"dataset": ds, "y_keys": [1]}, GOOD_DATASET),
    (
        "/api/export/figure-batch",
        lambda ds: {"figures": [{"dataset": ds, "y_keys": [1], "fmt": "svg"}]},
        GOOD_DATASET,
    ),
    (
        "/api/export/figure-animation",
        lambda ds: {
            "frames": [{"figure": {"dataset": ds, "y_keys": [1]}, "label": "a"}],
            "format": "zip",
        },
        GOOD_DATASET,
    ),
    ("/api/export/figure-hitmap", lambda ds: {"dataset": ds, "y_keys": [1]}, GOOD_DATASET),
    (
        "/api/export/figure-page",
        lambda ds: {
            "rows": 1,
            "cols": 1,
            "panels": [{"figure": {"dataset": ds, "y_keys": [1]}, "row": 0, "col": 0}],
        },
        GOOD_DATASET,
    ),
    ("/api/export/xrd-csv", lambda ds: {"dataset": ds}, GOOD_DATASET),
    ("/api/export/hdf5", lambda ds: {"dataset": ds}, GOOD_DATASET),
    ("/api/export/origin", lambda ds: {"dataset": ds}, GOOD_DATASET),
    (
        "/api/export/consolidated",
        lambda ds: {"datasets": [{"dataset": ds, "name": "a"}]},
        GOOD_DATASET,
    ),
    ("/api/export/opj", lambda ds: {"datasets": [{"dataset": ds, "name": "a"}]}, GOOD_DATASET),
    (
        "/api/export/origin-project",
        lambda ds: {"datasets": [{"dataset": ds, "name": "a"}]},
        GOOD_DATASET,
    ),
    (
        "/api/aggregate/confidence-band",
        lambda ds: {"datasets": [ds, GOOD_DATASET]},
        GOOD_DATASET,
    ),
    (
        "/api/aggregate/algebra",
        lambda ds: {"dataset_a": ds, "dataset_b": GOOD_DATASET, "operation": "A+B"},
        GOOD_DATASET,
    ),
    ("/api/corrections/apply", lambda ds: {"dataset": ds}, GOOD_DATASET),
    (
        "/api/spectral/workbench",
        lambda ds: {"dataset": ds, "operation": "fft", "channels": [0]},
        MAP_GOOD,
    ),
    (
        "/api/spectral/spectrogram",
        lambda ds: {"dataset": ds, "channel": 0, "segment_len": 8, "overlap": 0.5},
        SPECTRUM_GOOD,
    ),
    (
        "/api/transform/resample",
        lambda ds: {"dataset": ds, "mode": "n_points", "n_points": 5},
        GOOD_DATASET,
    ),
    (
        "/api/transform/sigop",
        lambda ds: {"dataset": ds, "method": "reduce-nth", "channels": [0], "args": {"n": 2}},
        GOOD_DATASET,
    ),
    (
        "/api/transform/average",
        lambda ds: {
            "curves": [{"name": "a", "dataset": GOOD_DATASET}, {"name": "b", "dataset": ds}]
        },
        GOOD_DATASET,
    ),
    (
        "/api/sims/process",
        lambda ds: {"dataset": ds, "smoothing": {"method": "moving", "window": 2}},
        GOOD_DATASET,
    ),
    (
        "/api/sims/compare",
        lambda ds: {"profiles": [{"name": "a", "dataset": ds}], "species": ["a"]},
        GOOD_DATASET,
    ),
    ("/api/sims/region", lambda ds: {"dataset": ds, "lo": 0.0, "hi": 1.0}, GOOD_DATASET),
    ("/api/rsm/analyze", lambda ds: {"dataset": ds, "n_peaks": 1}, RSM_GOOD),
    ("/api/rsm/linecut", lambda ds: {"dataset": ds, "direction": "h", "value": 10.0}, RSM_GOOD),
    (
        "/api/rsm/cut-segment",
        lambda ds: {"dataset": ds, "p0": [20.0, 9.5], "p1": [21.0, 10.5], "n": 16},
        RSM_GOOD,
    ),
    ("/api/rsm/projection", lambda ds: {"dataset": ds}, RSM_GOOD),
    ("/api/rsm/sector", lambda ds: {"dataset": ds, "q_min": 0.0, "q_max": 10.0}, RSM_Q_GOOD),
    (
        "/api/rsm/chi-profile",
        lambda ds: {"dataset": ds, "q_min": 0.0, "q_max": 10.0},
        RSM_Q_GOOD,
    ),
    (
        "/api/rsm/box",
        lambda ds: {"dataset": ds, "x_min": 20.0, "x_max": 21.0, "y_min": 9.5, "y_max": 10.5},
        RSM_GOOD,
    ),
    (
        "/api/rsm/box-stats",
        lambda ds: {"dataset": ds, "x_min": 20.0, "x_max": 21.0, "y_min": 9.5, "y_max": 10.5},
        RSM_GOOD,
    ),
    ("/api/fitting/global", _global_fit_body, GOOD_DATASET),
    ("/api/fitting/global/job", _global_fit_body, GOOD_DATASET),
    ("/api/fitting/compare-datasets", _compare_body, COMPARE_GOOD),
    ("/api/fitting/compare-datasets/job", _compare_body, COMPARE_GOOD),
    ("/api/map-ops/apply", lambda ds: {"dataset": ds, "op": "transpose"}, MAP_GOOD),
    ("/api/map-ops/apply", lambda ds: {"dataset": ds, "op": "fft2d"}, MAP_GOOD),
    (
        "/api/map-ops/apply",
        lambda ds: {"dataset": ds, "op": "image_filter", "filter_kind": "median"},
        MAP_GOOD,
    ),
    (
        "/api/map-ops/grid",
        lambda ds: {"dataset": ds, "x_col": 0, "y_col": 1, "z_col": 2, "method": "linear"},
        MAP_GOOD,
    ),
    ("/api/map-ops/formula", lambda ds: {"dataset": ds, "expr": "z * 2"}, MAP_GOOD),
    (
        "/api/map-ops/extract",
        lambda ds: {"maps": [{"name": "a", "dataset": ds}], "x": 0.5, "y": 0.5},
        MAP_GOOD,
    ),
    (
        "/api/map-stack-fit/job",
        lambda ds: {
            "datasets": [ds, ds, ds], "layer_names": ["a", "b", "c"],
            "x_values": [0.0, 1.0, 2.0], "model": "Linear",
        },
        MAP_GOOD,
    ),
    ("/api/map-analysis/peaks", lambda ds: {"dataset": ds}, PEAK_MAP_GOOD),
    (
        "/api/map-analysis/volume",
        lambda ds: {"dataset": ds, "region": {"kind": "rect", "x0": 0, "x1": 4, "y0": 0, "y1": 4}},
        PEAK_MAP_GOOD,
    ),
    ("/api/math-extras/surface-area", lambda ds: {"dataset": ds}, MAP_GOOD),
    ("/api/math-extras/correlate", lambda ds: {"dataset": ds, "other": MAP_GOOD}, MAP_GOOD),
    ("/api/math-extras/correlate", lambda ds: {"dataset": MAP_GOOD, "other": ds}, MAP_GOOD),
    ("/api/refl-map/extract", lambda ds: {"dataset": ds}, REFL_MAP_GOOD),
]

# Routes the enumeration finds that the sweep deliberately does not probe.
# Every entry needs a reason; a stale entry fails the completeness test.
EXEMPT = {
    "/api/datasets/patch": (
        "takes a dataset_handle and cell patches, never a dataset payload, so "
        "there is no dataset to malform; unknown handles (409) and out-of-range "
        "cells (422) are covered in test_dataset_patch.py"
    ),
    "/api/export/origin-com": (
        "the COM availability gate returns 409 before any dataset is parsed on "
        "non-Windows/CI machines, so the probe cannot reach from_dict here; "
        "its parse sits behind the same except tuple as the swept routes"
    ),
}

_CASE_PARAMS = [pytest.param(path, body, good, id=path) for path, body, good in CASES]


def _dataset_routes() -> set[str]:
    """Every POST route whose request-body schema transitively contains a
    property whose name mentions ``dataset`` (``dataset``, ``datasets``,
    ``dataset_a``, ``bg_dataset``, ...), resolved through ``$ref``s, arrays,
    and allOf/anyOf/oneOf composition."""
    spec = app.openapi()
    components = spec.get("components", {}).get("schemas", {})

    def has_dataset(schema: Any, seen: frozenset[str]) -> bool:
        if not isinstance(schema, dict):
            return False
        if "$ref" in schema:
            name = schema["$ref"].rsplit("/", 1)[-1]
            if name in seen:
                return False
            return has_dataset(components.get(name, {}), seen | {name})
        for key, sub in (schema.get("properties") or {}).items():
            if "dataset" in key or has_dataset(sub, seen):
                return True
        for comb in ("allOf", "anyOf", "oneOf"):
            if any(has_dataset(sub, seen) for sub in schema.get(comb) or []):
                return True
        if has_dataset(schema.get("items"), seen):
            return True
        extra = schema.get("additionalProperties")
        return isinstance(extra, dict) and has_dataset(extra, seen)

    found = set()
    for path, ops in spec.get("paths", {}).items():
        body_schema = (
            (ops.get("post") or {})
            .get("requestBody", {})
            .get("content", {})
            .get("application/json", {})
            .get("schema")
        )
        if body_schema and has_dataset(body_schema, frozenset()):
            found.add(path)
    return found


def test_sweep_covers_every_dataset_route() -> None:
    """The enumeration half: CASES + EXEMPT must equal the app's actual
    dataset-bearing POST routes — a new route lands in the sweep or names a
    reason, and a renamed/removed route can't linger here."""
    expected = _dataset_routes()
    covered = {path for path, _, _ in CASES} | set(EXEMPT)
    missing = sorted(expected - covered)
    assert not missing, (
        f"dataset-bearing route(s) not in the malformed-dataset sweep: {missing}; "
        "add a CASES entry with a minimal valid body (or an EXEMPT entry with a reason)"
    )
    stale = sorted(covered - expected)
    assert not stale, (
        f"swept route(s) no longer exist or no longer carry a dataset field: {stale}; "
        "remove or update the CASES/EXEMPT entry"
    )


@pytest.mark.parametrize(("path", "body", "good"), _CASE_PARAMS)
def test_malformed_dataset_is_422_not_500(path: str, body: Any, good: dict[str, Any]) -> None:
    r = client.post(path, json=body(BAD_DATASET))
    assert r.status_code == 422, f"{path} returned {r.status_code}"


@pytest.mark.parametrize(("path", "body", "good"), _CASE_PARAMS)
def test_guard_does_not_over_fire_on_a_valid_dataset(
    path: str, body: Any, good: dict[str, Any]
) -> None:
    """The paired sanity half — a well-formed payload must NOT become a 422.
    This is what makes the BAD probe attributable to the dataset field."""
    r = client.post(path, json=body(good))
    assert r.status_code != 422, f"{path} rejected a valid dataset: {r.text[:300]}"


def test_semiconductor_underflowed_eg_is_422_not_500() -> None:
    r = client.post(
        "/api/semiconductor/fermi-level",
        json={"eg": 100.0, "me_star": 1.0, "mh_star": 1.0, "nd": 1e16, "na": 0.0, "t": 300.0},
    )
    assert r.status_code == 422


def test_fitting_empty_arrays_is_422_not_500() -> None:
    r = client.post(
        "/api/fitting/fit",
        json={"model": "Linear", "x": [], "y": [], "p0": [1.0, 0.0]},
    )
    assert r.status_code == 422

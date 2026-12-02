"""The map-analysis default columns the frontend mirrors (``lib/mapBackendColumns.ts``).

``tests/fixtures/wire/map_default_columns.json`` is the contract: this test resolves each
case with the backend's own ``_defaults`` and through ``/api/map-analysis/volume`` (a
request with no picks must read the same columns an explicit request for them does), and
``mapBackendColumns.test.ts`` asserts the TypeScript mirror gives the same answers.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc._map_points import _defaults
from quantized.datastruct import DataStruct

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "map_default_columns.json").read_text(
        encoding="utf-8"
    )
)["cases"]
client = TestClient(create_app())


def _ds(labels: list[str], metadata: dict[str, object]) -> DataStruct:
    n = len(labels)
    xs, ys = np.meshgrid(np.arange(4.0), np.arange(3.0))
    cols = [xs.ravel(), ys.ravel()] + [np.arange(12.0) + k for k in range(n - 2)]
    values = np.column_stack(cols[:n]) if n >= 2 else np.zeros((12, n))
    return DataStruct(
        time=np.arange(12.0), values=values, labels=labels, units=[""] * n, metadata=dict(metadata)
    )


@pytest.mark.parametrize("case", CASES, ids=lambda c: "-".join(c["labels"]))
def test_backend_defaults_match_fixture(case: dict[str, object]) -> None:
    ds = _ds(case["labels"], case["metadata"])  # type: ignore[arg-type]
    try:
        got: list[int] | None = list(_defaults(ds))
    except ValueError:
        got = None
    assert got == case["expected"]


@pytest.mark.parametrize(
    "case",
    [c for c in CASES if c["expected"] is not None and len(c["labels"]) >= 3],
    ids=lambda c: "-".join(c["labels"]),
)
def test_request_without_picks_equals_explicit_request(case: dict[str, object]) -> None:
    ds = _ds(case["labels"], case["metadata"])  # type: ignore[arg-type]
    payload = ds.to_dict()
    region = {"kind": "rect", "x0": -0.5, "x1": 2.5, "y0": -0.5, "y1": 1.5}
    bare = client.post("/api/map-analysis/volume", json={"dataset": payload, "region": region})
    x, y, z = case["expected"]  # type: ignore[misc]
    explicit = client.post(
        "/api/map-analysis/volume",
        json={"dataset": payload, "region": region, "x_col": x, "y_col": y, "z_col": z},
    )
    assert bare.status_code == explicit.status_code
    if bare.status_code == 200:
        assert bare.json()["values"] == explicit.json()["values"]

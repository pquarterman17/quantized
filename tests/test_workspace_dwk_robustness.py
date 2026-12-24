"""Damaged or unusual ``.dwk`` content in the headless reader, and a lossless
read of every supported version."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.desktop_project_file import WORKSPACE_VERSIONS
from quantized.io.workspace_dwk_read import _folder_paths, parse_workspace, read_workspace


def _doc(version: int = 13, **data: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "time": [1, "-0"],
        "values": [[1, "NaN"], ["Infinity", "-Infinity"]],
        "labels": ["m", "g"],
        "units": ["emu", ""],
        "metadata": {"source_format": "csv", "nested": {"a": [1, 2]}},
        "cat_levels": {"1": ["lo", "hi"]},
        "level_order": {"1": [1, 0]},
    }
    payload.update(data)
    dataset = {
        "id": "a",
        "name": "run",
        "data": payload,
        "raw": payload,
        "folderId": "f2",
        "source": {"kind": "path", "path": "/data/run.csv"},
        "formulas": [{"name": "g", "expr": "A"}],
        "corrections": {"yOff": 1},
        "notes": "n",
        "tags": ["t"],
    }
    return {
        "format": "quantized-workspace",
        "version": version,
        "datasets": [dataset],
        "folders": [
            {"id": "f1", "name": "P", "parentId": None},
            {"id": "f2", "name": "L", "parentId": "f1"},
        ],
        "activeId": "a",
        "pipeline": [{"kind": "fit"}],
        "savedAt": "2026-01-01T00:00:00Z",
    }


@pytest.mark.parametrize("version", WORKSPACE_VERSIONS)
def test_every_supported_version_reads_without_loss(version: int) -> None:
    ws = parse_workspace(json.dumps(_doc(version)))
    d = ws.datasets[0]
    assert (ws.version, ws.active_id, ws.warnings) == (version, "a", ())
    assert ws.saved_at == "2026-01-01T00:00:00Z" and ws.pipeline == ({"kind": "fit"},)
    for struct in (d.data, d.raw):
        assert struct is not None
        np.testing.assert_array_equal(struct.values, [[1.0, math.nan], [math.inf, -math.inf]])
        assert math.copysign(1.0, struct.time[1]) < 0
        assert struct.labels == ("m", "g") and struct.units == ("emu", "")
        assert dict(struct.metadata)["nested"] == {"a": [1, 2]}
        assert dict(struct.cat_levels or {}) == {1: ("lo", "hi")}
        assert dict(struct.level_order or {}) == {1: (1, 0)}
    assert d.folder_path == ("P", "L") and d.source_path == "/data/run.csv"
    assert d.formulas[0]["expr"] == "A" and d.corrections == {"yOff": 1}
    assert d.notes == "n" and d.tags == ("t",)


def test_an_integer_past_the_float_range_refuses_with_a_value_error() -> None:
    with pytest.raises(ValueError, match="too large"):
        parse_workspace(json.dumps(_doc(time=[10**400, 2])))


def test_a_partly_unreadable_level_table_is_reported() -> None:
    ws = parse_workspace(json.dumps(_doc(cat_levels={"1": ["lo"], "0": "abc"})))
    assert any("part of its cat_levels" in w for w in ws.warnings)


def test_a_repeated_id_is_ambiguous() -> None:
    doc = _doc()
    doc["datasets"].append({**doc["datasets"][0], "name": "other"})
    ws = parse_workspace(json.dumps(doc))
    assert [d.name for d in ws.datasets] == ["run", "other"]
    with pytest.raises(KeyError, match="have the id"):
        ws.dataset("a")


def test_only_referenced_folder_paths_are_built() -> None:
    chain = [
        {"id": f"f{i}", "name": str(i), "parentId": f"f{i - 1}" if i else None}
        for i in range(2000)
    ]
    assert list(_folder_paths(chain, {"f1", "missing"}).items()) == [("f1", ("0", "1"))]


def test_a_file_with_a_byte_order_mark_reads(tmp_path: Path) -> None:
    path = tmp_path / "p.dwk"
    path.write_text(json.dumps(_doc()), encoding="utf-8-sig")
    assert read_workspace(path).datasets[0].name == "run"

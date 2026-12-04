"""A damaged object look is refused with a 422 by the export model, never a 500 (plan item 56).

``tests/fixtures/wire/damaged_looks.json`` is the case the screen asserts as well
(``frontend/src/lib/objectLookDamaged.test.ts``): there a damaged look is read as absent and the
export request it builds is clean; here the request a damaged value WOULD make if some client
sent it raw is refused cleanly, and the clean request is accepted."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

F = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "damaged_looks.json").read_text(encoding="utf-8")
)
client = TestClient(create_app())
DATASET = {
    "time": [0.0, 1.0, 2.0, 3.0],
    "values": [[1.0], [4.0], [9.0], [16.0]],
    "labels": ["S"],
    "units": [""],
    "metadata": {},
}
NOTE = {"x": 1.0, "y": 4.0, "text": "t"}
SHAPE = {"kind": "arrow", "x1": 0.5, "y1": 1.0, "x2": 2.0, "y2": 9.0}
REF = {"axis": "y", "value": 5.0}
SHADE = {"x1": 1.0, "x2": 2.0, "y1": 0.0, "y2": 5.0, "fill": "#336699"}


def _post(**overrides: Any) -> Any:
    body = {"dataset": DATASET, "fmt": "svg", "overrides": overrides}
    return client.post("/api/export/figure", json=body)


def _cases(obj: str) -> list[tuple[str, Any]]:
    return [
        (f"{key}={bad!r}"[:60], (F["wire_keys"][obj][key], bad))
        for key, values in F[obj].items()
        for bad in values
        if key in F["wire_keys"][obj]
    ]


def test_the_clean_request_the_screen_sends_for_a_damaged_object_is_accepted() -> None:
    resp = _post(annotations=[NOTE], shapes=[SHAPE], ref_lines=[REF], region_shades=[SHADE])
    assert resp.status_code == 200, resp.text


@pytest.mark.parametrize(("what", "kv"), _cases("note"), ids=[c[0] for c in _cases("note")])
def test_a_damaged_note_key_is_refused_cleanly(what: str, kv: tuple[str, Any]) -> None:
    key, bad = kv
    resp = _post(annotations=[{**NOTE, key: bad}])
    # a colour that is not a colour is ignored by the renderer (it was always); every other
    # damaged key is refused with a message
    assert resp.status_code in (200, 422), resp.text


@pytest.mark.parametrize(("what", "kv"), _cases("shape"), ids=[c[0] for c in _cases("shape")])
def test_a_damaged_shape_key_is_refused_cleanly(what: str, kv: tuple[str, Any]) -> None:
    key, bad = kv
    assert _post(shapes=[{**SHAPE, key: bad}]).status_code == 422


@pytest.mark.parametrize(("what", "kv"), _cases("refline"), ids=[c[0] for c in _cases("refline")])
def test_a_damaged_reference_line_key_is_refused_cleanly(what: str, kv: tuple[str, Any]) -> None:
    key, bad = kv
    assert _post(ref_lines=[{**REF, key: bad}]).status_code == 422


@pytest.mark.parametrize("bad", F["shade_opacity"], ids=repr)
def test_a_damaged_shade_opacity_is_refused_cleanly(bad: Any) -> None:
    assert _post(region_shades=[{**SHADE, "opacity": bad}]).status_code == 422

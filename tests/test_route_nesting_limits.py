"""Deeply nested JSON is refused cleanly, and never persisted."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io import prefs_store


def _nested(depth: int) -> str:
    return '{"a":' * depth + "1" + "}" * depth


@pytest.fixture
def client(tmp_path, monkeypatch) -> TestClient:
    monkeypatch.setenv("QZ_CONFIG_DIR", str(tmp_path))
    return TestClient(app, raise_server_exceptions=False)


def _put(client: TestClient, depth: int):  # type: ignore[no-untyped-def]
    return client.put(
        "/api/prefs",
        content=f'{{"slots":{{"qz.prefs":{_nested(depth)}}}}}',
        headers={"content-type": "application/json"},
    )


def test_prefs_depth_cap(client: TestClient) -> None:
    assert _put(client, prefs_store.MAX_SLOT_DEPTH).status_code == 200
    assert _put(client, prefs_store.MAX_SLOT_DEPTH + 1).status_code == 422
    for depth in (300, 100_000):
        assert _put(client, depth).status_code == 422
    assert client.get("/api/prefs").status_code == 200


@pytest.mark.parametrize("depth", [300, 100_000])
def test_prefs_file_already_too_deep_still_loads(client: TestClient, depth: int) -> None:
    prefs_store.prefs_path().write_text(
        f'{{"version":1,"slots":{{"qz.prefs":{_nested(depth)}}}}}', encoding="utf-8"
    )
    response = client.get("/api/prefs")
    assert response.status_code == 200
    assert response.json()["slots"] == {}


@pytest.mark.parametrize("depth", [990, 5000])
def test_rejected_nested_input_is_a_422(client: TestClient, depth: int) -> None:
    response = client.post(
        "/api/fitting/fit",
        content='{"x":[' + "[" * depth + "]" * depth + "]}",
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 422

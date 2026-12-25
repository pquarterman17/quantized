"""Deeply nested JSON is refused cleanly, and never persisted."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io import prefs_store
from quantized.routes import _offloop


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


def _fit(client: TestClient, depth: int):  # type: ignore[no-untyped-def]
    return client.post(
        "/api/fitting/fit",
        content='{"x":[' + "[" * depth + "]" * depth + "]}",
        headers={"content-type": "application/json"},
    )


def _unparsed(response) -> bool:  # type: ignore[no-untyped-def]
    """The framework's answer when the JSON decoder itself gives up on the body."""
    detail = {"detail": "There was an error parsing the body"}
    return bool(response.status_code == 400 and response.json() == detail)


def test_rejected_nested_input_is_a_422(client: TestClient) -> None:
    assert _fit(client, 600).status_code == 422


@pytest.mark.parametrize("depth", [980, 990, 5000, 400_000])
def test_input_near_or_past_the_decoder_limit_is_a_client_error(
    client: TestClient, depth: int
) -> None:
    """How deep the decoder reads depends on the interpreter: Python 3.11 stops
    before 990, Windows before 5000."""
    response = _fit(client, depth)
    assert response.status_code == 422 or _unparsed(response)


def test_input_the_decoder_gives_up_on_is_a_400(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The decoder's own refusal, forced, so that every platform checks it."""

    def too_deep(_body: bytes | str) -> object:
        raise RecursionError("maximum recursion depth exceeded")

    monkeypatch.setattr(_offloop, "_loads", too_deep)
    assert _unparsed(_fit(client, 1))

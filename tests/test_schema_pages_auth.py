"""The generated schema pages need the API token like the API they describe."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.auth import TOKEN_HEADER

PAGES = ["/openapi.json", "/docs", "/docs/oauth2-redirect", "/redoc"]


@pytest.mark.parametrize("path", PAGES)
def test_schema_page_needs_the_token(path: str) -> None:
    client = TestClient(app)
    assert client.get(path).status_code == 200
    del client.headers[TOKEN_HEADER]
    assert client.get(path).status_code == 401
    assert client.head(path).status_code == 401

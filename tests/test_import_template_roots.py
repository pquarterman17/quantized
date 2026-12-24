"""BUG-039: the template route reads the same allowed folders as everything else."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import quantized.data_roots as data_roots
from quantized.app import app


def test_the_template_route_follows_data_roots(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    allowed = tmp_path / "allowed"
    allowed.mkdir()
    monkeypatch.setattr(data_roots, "allowed_data_roots", lambda: (str(allowed.resolve()),))
    client = TestClient(app)
    outside = tmp_path / "t.otp"
    outside.write_bytes(b"x")
    r = client.get("/api/import/template", params={"path": str(outside)})
    assert r.status_code == 403
    r = client.get("/api/import/template", params={"path": str(allowed / "missing.otp")})
    assert r.status_code == 404

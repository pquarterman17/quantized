"""Path invariants the HTTP routes enforce before they touch the filesystem:
network and device paths are judged lexically on Windows, a drive-root working
directory is not a data root, and read consent grants no write."""

from __future__ import annotations

import os
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized import data_roots, desktop_consent
from quantized.app import create_app

FIX = Path(__file__).parent / "fixtures"

NETWORK = [
    r"\\host\share\a.dat",
    "//host/share/a.dat",
    r"\/host/share/a.dat",
    r"\\?\UNC\host\share\a.dat",
    r"\\.\pipe\a",
    r"\\?\GLOBALROOT\a",
    r"\??\UNC\host\share\a.dat",
]


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app())


@pytest.fixture
def windows(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Pretend to be Windows and record every path realpath is asked about."""
    monkeypatch.setattr(data_roots, "_WINDOWS", True, raising=False)
    monkeypatch.delenv("QZ_DATA_ROOTS", raising=False)
    seen: list[str] = []
    real = os.path.realpath

    def spy(path: Any, **kw: Any) -> Any:
        seen.append(os.fspath(path))
        return real(path, **kw)

    monkeypatch.setattr(os.path, "realpath", spy)
    return seen


def _calls(client: TestClient, path: str) -> dict[str, Any]:
    """Every route that takes a server-side path, given ``path``."""
    return {
        "import": client.post("/api/parsers/import", json={"path": path}),
        "books": client.post("/api/parsers/books/data", json={"book_id": "b", "path": path}),
        "database": client.post(
            "/api/database/sqlite/query", json={"path": path, "query": "select 1"}
        ),
        "template": client.get("/api/import/template", params={"path": path}),
        "structure": client.post("/api/structures/import", json={"path": path}),
        "convert": client.post("/api/convert/preview", json={"paths": [path]}),
        "browse": client.get("/api/convert/browse", params={"path": path}),
        "search": client.post("/api/project-search/folder", json={"folder": path, "query": "x"}),
    }


@pytest.mark.parametrize("path", NETWORK)
def test_network_paths_are_refused_without_resolving_them(
    client: TestClient, windows: list[str], path: str
) -> None:
    for name, response in _calls(client, path).items():
        assert response.status_code == 403, (name, response.text)
    assert path not in windows
    assert data_roots.is_inside_data_roots(path) is False and path not in windows


def test_source_watch_reports_a_network_path_as_outside_without_resolving_it(
    client: TestClient, windows: list[str]
) -> None:
    from quantized.routes.source_watch import _stat_one

    assert _stat_one(NETWORK[0]).state == "outside"
    assert NETWORK[0] not in windows


def test_a_consented_or_allowed_network_path_still_passes(
    windows: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("QZ_DATA_ROOTS", r"\\Server\Homes\me")
    ok = data_roots.is_refused_network_path
    assert not ok(r"\\server\homes\me\run\a.dat")
    assert not ok("//server/homes/me")
    assert ok(r"\\server\homes\other\a.dat")
    assert ok(r"\\server\homes\me-too\a.dat")
    assert ok(r"\\server\homes\me\..\other\a.dat")
    assert ok(r"\\elsewhere\homes\me\a.dat")
    picked = r"\\nas\lab\picked.dat"
    monkeypatch.setitem(desktop_consent._granted, picked, picked)
    assert not ok(picked)
    assert ok(r"\\nas\lab\sibling.dat")
    # Ordinary local paths, and any path off Windows, are untouched.
    assert not ok(r"C:\Users\me\a.dat") and not ok("relative/a.dat")
    monkeypatch.setattr(data_roots, "_WINDOWS", False)
    assert not ok("//tmp/a.dat")


def test_ordinary_import_still_works_under_the_windows_rule(
    client: TestClient, windows: list[str], tmp_path: Path
) -> None:
    f = shutil.copy(FIX / "qd_edp124.dat", tmp_path / "a.dat")
    assert client.post("/api/parsers/import", json={"path": str(f)}).status_code == 200


def test_a_filesystem_root_working_directory_is_not_a_data_root(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("QZ_DATA_ROOTS", raising=False)
    monkeypatch.chdir(os.path.abspath(os.sep))
    assert os.path.realpath(os.sep) not in data_roots.allowed_data_roots()
    assert not data_roots.is_inside_data_roots("/etc/hostname")
    assert data_roots.is_inside_data_roots(tempfile.gettempdir() + os.sep + "a.dat")


@pytest.mark.parametrize(
    ("url", "body"),
    [
        ("/api/project-search/folder", {"folder": "/usr/share", "query": "a"}),
        ("/api/convert/preview", {"paths": ["/usr/share/a.dat"]}),
    ],
)
def test_the_refusal_does_not_claim_a_root_working_folder_is_allowed(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, url: str, body: dict[str, Any]
) -> None:
    monkeypatch.delenv("QZ_DATA_ROOTS", raising=False)
    monkeypatch.chdir(os.path.abspath(os.sep))
    r = client.post(url, json=body)
    assert r.status_code == 403, r.text
    assert "working folder unless it is a drive or filesystem root" in r.json()["detail"]


def test_an_ordinary_working_directory_is_still_a_data_root(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.chdir(tmp_path)
    assert os.path.realpath(tmp_path) in data_roots.allowed_data_roots()


@pytest.fixture
def consented_outside(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    """An input read-consented in a folder outside the roots, and a root."""
    inside, outside = tmp_path / "in", tmp_path / "out"
    inside.mkdir()
    outside.mkdir()
    f = Path(os.path.realpath(shutil.copy(FIX / "qd_edp124.dat", outside / "a.dat")))
    root = os.path.realpath(inside)
    monkeypatch.setattr("quantized.routes.convert_quick.allowed_data_roots", lambda: (root,))
    monkeypatch.setattr(
        "quantized.routes.convert_quick.allowed_data_prefixes", lambda: (root + os.sep,)
    )
    monkeypatch.setitem(desktop_consent._granted, str(f), str(f))
    return f, inside


@pytest.mark.parametrize("report", [True, False])
def test_read_consent_does_not_grant_a_write_beside_the_file(
    client: TestClient, consented_outside: tuple[Path, Path], report: bool
) -> None:
    f, _root = consented_outside
    r = client.post("/api/convert/run", json={"paths": [str(f)], "report": report})
    assert r.status_code == 422 and "choose an output folder" in r.json()["detail"]
    assert [p.name for p in f.parent.iterdir()] == ["a.dat"]


def test_a_consented_file_converts_into_an_allowed_output_folder(
    client: TestClient, consented_outside: tuple[Path, Path]
) -> None:
    f, root = consented_outside
    assert client.post("/api/convert/preview", json={"paths": [str(f)]}).status_code == 200
    r = client.post(
        "/api/convert/run", json={"paths": [str(f)], "out_dir": str(root), "format": "csv"}
    )
    assert r.status_code == 200, r.text
    job = r.json()["job_id"]
    for _ in range(300):
        if client.get(f"/api/jobs/{job}").json()["status"] == "done":
            break
        time.sleep(0.1)
    assert (root / "a.dat.csv").is_file()
    assert [p.name for p in f.parent.iterdir()] == ["a.dat"]

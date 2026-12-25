"""The stale-bundle check ``qz`` runs from a source checkout, and /api/about."""

from __future__ import annotations

import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from quantized import build_info
from quantized.app import create_app

HEAD = "a" * 40


def _checkout(tmp_path: Path, *, built: str = HEAD[:8], age_h: float = 1) -> tuple[Path, Path]:
    """A checkout with a stamped bundle built ``age_h`` hours from the source's mtime."""
    root = tmp_path / "repo"
    web = root / "src" / "quantized" / "web"
    web.mkdir(parents=True)
    (root / ".git" / "refs" / "heads").mkdir(parents=True)
    (root / ".git" / "HEAD").write_text("ref: refs/heads/main\n")
    (root / ".git" / "refs" / "heads" / "main").write_text(HEAD + "\n")
    src = root / "frontend" / "src"
    src.mkdir(parents=True)
    (src / "App.tsx").write_text("x")
    then = datetime.now(UTC) - timedelta(hours=2)
    os.utime(src / "App.tsx", (then.timestamp(), then.timestamp()))
    stamp = {"version": "1", "commit": built, "built": (then + timedelta(hours=age_h)).isoformat()}
    (web / build_info.STAMP_NAME).write_text(json.dumps(stamp))
    return root, web


def test_current_bundle_is_silent(tmp_path: Path) -> None:
    root, web = _checkout(tmp_path)
    assert build_info.stale_warning(web, root) is None


def test_another_commit_alone_is_silent(tmp_path: Path) -> None:
    root, web = _checkout(tmp_path, built="bbbbbbbb")
    assert build_info.stale_warning(web, root) is None


def test_changed_source_warns_with_both_commits_and_the_fix(tmp_path: Path) -> None:
    root, web = _checkout(tmp_path, built="bbbbbbbb")
    (root / "frontend" / "src" / "App.tsx").write_text("y")
    warning = build_info.stale_warning(web, root)
    assert warning is not None
    assert "changed after" in warning
    assert "bbbbbbbb" in warning and HEAD[:8] in warning
    assert "cd frontend && npm run build" in warning
    assert "\n" not in warning


def test_newer_source_warns_but_files_outside_the_bundle_do_not(tmp_path: Path) -> None:
    root, web = _checkout(tmp_path)
    src = root / "frontend" / "src"
    (src / "test").mkdir()
    for name in ("a.test.ts", "CLAUDE.md", "test/helper.ts"):
        (src / name).write_text("t")
    assert build_info.stale_warning(web, root) is None
    (src / "b.ts").write_text("t")
    assert "changed after" in (build_info.stale_warning(web, root) or "")


@pytest.mark.parametrize(
    "name", ["index.html", "package-lock.json", "vite.config.ts", "public/icon.svg"]
)
def test_bundle_inputs_outside_src_warn(tmp_path: Path, name: str) -> None:
    root, web = _checkout(tmp_path)
    path = root / "frontend" / name
    path.parent.mkdir(exist_ok=True)
    path.write_text("t")
    warning = build_info.stale_warning(web, root) or ""
    assert "may be OUT OF DATE" in warning and "changed after" in warning


def test_unstamped_bundle_warns(tmp_path: Path) -> None:
    root, web = _checkout(tmp_path)
    (web / build_info.STAMP_NAME).unlink()
    assert "no build stamp" in (build_info.stale_warning(web, root) or "")


def test_packed_ref_and_linked_worktree(tmp_path: Path) -> None:
    root, _ = _checkout(tmp_path)
    git = root / ".git"
    (git / "refs" / "heads" / "main").unlink()
    (git / "packed-refs").write_text(f"# pack-refs\n{HEAD} refs/heads/main\n")
    assert build_info.head_commit(root) == HEAD
    tree = tmp_path / "tree"
    linked = git / "worktrees" / "tree"
    linked.mkdir(parents=True)
    tree.mkdir()
    (tree / ".git").write_text(f"gitdir: {linked}\n")
    (linked / "HEAD").write_text("ref: refs/heads/main\n")
    (linked / "commondir").write_text("../..\n")
    assert build_info.head_commit(tree) == HEAD


def test_installed_package_is_never_a_checkout(tmp_path: Path) -> None:
    site = tmp_path / "venv" / "lib" / "site-packages" / "quantized"
    site.mkdir(parents=True)
    assert build_info.checkout_root(site) is None
    assert build_info.stale_warning(site, None) is None


def test_frozen_sidecar_is_never_a_checkout(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("sys.frozen", True, raising=False)
    assert build_info.checkout_root() is None


def test_about_route() -> None:
    client = TestClient(create_app(api_token="t" * 32), base_url="http://127.0.0.1")
    body = client.get("/api/about", headers={"Authorization": f"Bearer {'t' * 32}"}).json()
    assert body["license"] == "Apache-2.0"
    assert body["version"] and body["python"] and body["platform"]

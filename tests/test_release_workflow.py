"""The release workflow publishes the update file even when the macOS build never ran.

Auto-update is Windows-only, but ``updater-manifest`` used to need EVERY installer job to
succeed: a macOS runner GitHub never assigned left v0.58.0 and v0.59.0 without ``latest.json``,
and a "latest" release without it breaks the update check of every installed app.
"""

from __future__ import annotations

from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "release.yml"


def _jobs() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]


def test_one_failed_installer_does_not_skip_the_update_file() -> None:
    jobs = _jobs()
    assert jobs["installers"]["strategy"]["fail-fast"] is False
    manifest = jobs["updater-manifest"]
    assert manifest["needs"] == "installers"
    # A job whose `if` has no status function is skipped when a needed job failed.
    assert "!cancelled()" in manifest["if"] and "refs/tags/" in manifest["if"]


def test_the_update_file_still_needs_the_windows_installer_and_checksums_need_the_file() -> None:
    jobs = _jobs()
    script = jobs["updater-manifest"]["steps"][0]["run"]
    assert "set -euo pipefail" in script and "no -setup.exe found" in script
    assert "${nsis}.sig" in script
    cond = jobs["checksums"]["if"]
    assert "!cancelled()" in cond
    assert "needs.updater-manifest.result == 'success'" in cond

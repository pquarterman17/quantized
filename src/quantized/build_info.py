"""Is the web UI that ``qz`` serves the one this source tree would build?

``src/quantized/web`` is git-ignored build output, so a checkout can serve a
bundle many commits old without a word. The Vite build writes a stamp beside it
(``build-stamp.json``: version, commit, build time); from a source checkout this
compares it with the newest bundle input under ``frontend/``. A commit that
touches none of them leaves the bundle current, so HEAD alone never warns; it is
named in the warning. Git is never run: HEAD and refs are read directly.
Standard library only, so the launcher can use it without slowing a cold start.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime
from pathlib import Path

__all__ = [
    "STAMP_NAME",
    "checkout_root",
    "head_commit",
    "read_stamp",
    "stale_reason",
    "stale_warning",
]

STAMP_NAME = "build-stamp.json"
_REBUILD = "cd frontend && npm run build"
# Bundle inputs under ``frontend/`` beside ``src/`` and ``public/``.
_INPUT_FILES = ("index.html", "package-lock.json", "vite.config.ts")


def checkout_root(package_dir: Path | None = None) -> Path | None:
    """The source checkout the package runs from, else None (an installed
    wheel or the frozen sidecar have no ``.git`` two levels up)."""
    if getattr(sys, "frozen", False):
        return None
    package = (package_dir or Path(__file__).parent).resolve()
    if package.parent.name != "src":
        return None
    root = package.parent.parent
    if (root / ".git").exists() and (root / "frontend" / "src").is_dir():
        return root
    return None


def _git_dirs(root: Path) -> tuple[Path, Path]:
    """``(git dir, common dir)``: they differ in a linked worktree, where
    ``.git`` is a file and branch refs live in the main repository."""
    git = root / ".git"
    if git.is_file():
        line = git.read_text(encoding="utf-8").strip()
        git = (root / line.removeprefix("gitdir:").strip()).resolve()
    common = git / "commondir"
    if common.is_file():
        return git, (git / common.read_text(encoding="utf-8").strip()).resolve()
    return git, git


def head_commit(root: Path) -> str | None:
    """HEAD's full commit hash, or None when it cannot be read."""
    try:
        git, common = _git_dirs(root)
        head = (git / "HEAD").read_text(encoding="utf-8").strip()
        if not head.startswith("ref:"):
            return head or None
        ref = head.removeprefix("ref:").strip()
        for base in (git, common):
            if (base / ref).is_file():
                return (base / ref).read_text(encoding="utf-8").strip() or None
        for line in (common / "packed-refs").read_text(encoding="utf-8").splitlines():
            sha, _, name = line.partition(" ")
            if name == ref:
                return sha
    except (OSError, UnicodeError):
        return None
    return None


def read_stamp(web_dir: Path) -> dict[str, str] | None:
    """The stamp the Vite build wrote, or None if absent or unreadable."""
    try:
        data = json.loads((web_dir / STAMP_NAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    return {k: v for k, v in data.items() if isinstance(v, str)}


def _is_input(name: str) -> bool:
    """Whether a file under ``frontend/src`` can reach the bundle."""
    return ".test." not in name and not name.endswith(".md")


def _source_newer_than(src: Path, when: float) -> bool:
    """Whether a file the bundle is built from changed after ``when``."""
    stack = [str(src)]
    while stack:
        try:
            with os.scandir(stack.pop()) as entries:
                for entry in entries:
                    if entry.is_dir(follow_symlinks=False):
                        if entry.path != str(src / "test"):  # test helpers only
                            stack.append(entry.path)
                    elif _is_input(entry.name) and entry.stat().st_mtime > when:
                        return True
        except OSError:
            continue
    return False


def _inputs_newer_than(frontend: Path, when: float) -> bool:
    for name in _INPUT_FILES:
        try:
            if (frontend / name).stat().st_mtime > when:
                return True
        except OSError:
            continue
    return any(_source_newer_than(frontend / sub, when) for sub in ("src", "public"))


def stale_reason(web_dir: Path, root: Path | None) -> str | None:
    """Why the bundle in ``web_dir`` may be out of date for checkout ``root``, as
    one plain sentence; None when it is current, absent, or not a checkout."""
    if root is None or not web_dir.is_dir():
        return None
    stamp = read_stamp(web_dir)
    if stamp is None:
        return "it has no build stamp, so it predates this check"
    try:
        when = datetime.fromisoformat(stamp.get("built", "").replace("Z", "+00:00")).timestamp()
    except ValueError:
        return "its build stamp has no readable build time"
    if not _inputs_newer_than(root / "frontend", when):
        return None
    # File times only: a branch switch and back rewrites them, hence "may be".
    reason = "frontend source files changed after it was built"
    built = stamp.get("commit", "")
    head = head_commit(root)
    if head and built and built != "unknown" and not head.startswith(built):
        reason += f" (built from {built[:8]}, the checkout is at {head[:8]})"
    return reason


def stale_warning(web_dir: Path, root: Path | None) -> str | None:
    """The launcher's one-line warning, or None."""
    reason = stale_reason(web_dir, root)
    if reason is None:
        return None
    return f"[qz] WARNING: the web UI may be OUT OF DATE: {reason}. Rebuild it: {_REBUILD}"

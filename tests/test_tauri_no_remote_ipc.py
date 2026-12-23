"""The page in the desktop shell gets no Tauri IPC.

It is served by the local server, so to Tauri it is a remote origin: it could
only reach Tauri commands through a capability with ``remote`` URLs (or the
injected ``withGlobalTauri`` object). Dialog consent rests on the page not
having either (plans/TAURI_NATIVE_BRIDGE_PLAN.md, "Consent invariant").
"""

from __future__ import annotations

import json
import re
import tomllib
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN_KEYS = ("remote", "dangerousRemoteDomainIpcAccess")


def _keys(node: Any) -> Iterator[tuple[str, Any]]:
    if isinstance(node, dict):
        for key, value in node.items():
            yield key, value
            yield from _keys(value)
    elif isinstance(node, list):
        for item in node:
            yield from _keys(item)


def _violations(shell: Path) -> list[str]:
    """What under a ``src-tauri`` directory would hand the page Tauri IPC."""
    found: list[str] = []
    configs = [*shell.glob("*.conf.json"), *shell.glob("Tauri*.toml")]
    configs += [p for p in (shell / "capabilities").rglob("*") if p.is_file()]
    for path in configs:
        text = path.read_text(encoding="utf-8")
        if path.suffix == ".toml":
            data: Any = tomllib.loads(text)
        elif path.suffix == ".json":
            data = json.loads(text)
        else:  # .json5 or unknown: not parsed here, so not allowed to mention it
            if re.search(r"\b(remote|withGlobalTauri|with-global-tauri)\b", text):
                found.append(f"{path.name}: unparsed file mentions remote IPC")
            continue
        for key, value in _keys(data):
            if key in FORBIDDEN_KEYS:
                found.append(f"{path.name}: {key}")
            if key in ("withGlobalTauri", "with-global-tauri") and value is not False:
                found.append(f"{path.name}: {key}")
    # A capability can also be added from code at run time.
    for path in (shell / "src").rglob("*.rs"):
        text = path.read_text(encoding="utf-8")
        if re.search(r"\b(add_capability|CapabilityBuilder)\b", text):
            found.append(f"{path.name}: adds a capability at run time")
    return found


def test_the_shell_grants_the_page_no_ipc() -> None:
    assert (ROOT / "src-tauri" / "tauri.conf.json").is_file()
    assert _violations(ROOT / "src-tauri") == []


def test_the_release_config_override_adds_no_ipc() -> None:
    workflow = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert "withGlobalTauri" not in workflow
    assert "capabilities" not in workflow


@pytest.mark.parametrize(
    ("name", "text"),
    [
        ("tauri.conf.json", '{"app": {"withGlobalTauri": true}}'),
        ("tauri.windows.conf.json", '{"app": {"withGlobalTauri": true}}'),
        (
            "tauri.conf.json",
            '{"app": {"security": {"capabilities": [{"remote": {"urls": ["http://*"]}}]}}}',
        ),
        ("capabilities/main.json", '{"identifier": "m", "remote": {"urls": []}}'),
        ("capabilities/main.toml", '[remote]\nurls = ["http://127.0.0.1:*"]'),
        ("capabilities/main.json5", "{remote: {urls: []}}"),
        ("src/main.rs", "app.add_capability(x)?;"),
    ],
)
def test_the_check_sees_each_way_in(tmp_path: Path, name: str, text: str) -> None:
    target = tmp_path / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")
    assert _violations(tmp_path)

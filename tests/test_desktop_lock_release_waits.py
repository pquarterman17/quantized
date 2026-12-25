"""A project's lock is given up only after its running write has landed or
failed. The write carries the lock's token: released under it, the write could
only be refused, and the project would miss what was just saved."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

import quantized.desktop_bridge as bridge_mod
import quantized.desktop_project_lock as lockmod
from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import clear_consent
from quantized.desktop_project_file import WORKSPACE_FORMAT, WORKSPACE_VERSIONS

WAIT = 20.0  # a bound on every wait below; none is expected to be reached


class FakeWindow:
    def __init__(self, result: Any) -> None:
        self.result = result

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        return self.result


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    clear_consent()
    yield
    clear_consent()


def _doc(tag: str) -> str:
    version = max(WORKSPACE_VERSIONS)
    return json.dumps({"format": WORKSPACE_FORMAT, "version": version, "datasets": [], "t": tag})


def _saved(dest: Path) -> tuple[DesktopApi, str, str]:
    api = DesktopApi()
    api.attach(FakeWindow([str(dest)]))
    path = str(api.save_file_dialog(dest.name)["path"])
    token = api.project_lock_acquire(path)["record"]["token"]
    assert api.write_project_file(path, _doc("first"), token)["ok"] is True
    return api, path, token


class _Waiting(type(threading.Condition())):  # type: ignore[misc]
    """The bridge's condition, saying when a release has started to wait."""

    def __init__(self) -> None:
        super().__init__()
        self.release_waits = threading.Event()

    def wait_for(self, predicate: Any, timeout: float | None = None) -> bool:
        if not predicate():
            self.release_waits.set()
        return bool(super().wait_for(predicate, timeout))


def test_a_release_waits_for_the_running_write_of_that_project(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    api, path, token = _saved(tmp_path / "a.dwk")
    condition = _Waiting()
    monkeypatch.setattr(api, "_writes", condition)
    in_write, let_write_finish = threading.Event(), threading.Event()
    order: list[str] = []
    real_replace, real_release = bridge_mod.atomic_replace_file, lockmod.release

    def held_replace(*args: Any, **kwargs: Any) -> bytes:
        in_write.set()  # the write is under way, the lock's token already checked
        assert let_write_finish.wait(WAIT)
        written = real_replace(*args, **kwargs)
        order.append("write landed")
        return written

    def release(*args: Any, **kwargs: Any) -> Any:
        order.append("lock released")
        return real_release(*args, **kwargs)

    monkeypatch.setattr(bridge_mod, "atomic_replace_file", held_replace)
    monkeypatch.setattr(lockmod, "release", release)
    results: dict[str, dict[str, Any]] = {}

    def write() -> None:
        results["write"] = api.write_project_file(path, _doc("second"), token, True)

    def give_up() -> None:
        results["release"] = api.project_lock_release(path, token)

    writer = threading.Thread(target=write)
    writer.start()
    assert in_write.wait(WAIT)
    releaser = threading.Thread(target=give_up)  # the page opened another project
    releaser.start()
    assert condition.release_waits.wait(WAIT), "the release did not wait for the write"
    assert order == []
    let_write_finish.set()
    writer.join(WAIT)
    releaser.join(WAIT)

    assert order == ["write landed", "lock released"]
    assert results["write"] == {"ok": True, "path": path}
    assert results["release"] == {"released": True}
    assert Path(path).read_text(encoding="utf-8") == _doc("second")
    assert lockmod.read(path) is None


def test_a_write_of_another_project_does_not_hold_a_release_back(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    api, path_a, token_a = _saved(tmp_path / "a.dwk")
    api.attach(FakeWindow([str(tmp_path / "b.dwk")]))
    path_b = str(api.save_file_dialog("b.dwk")["path"])
    token_b = api.project_lock_acquire(path_b)["record"]["token"]
    in_write, let_write_finish = threading.Event(), threading.Event()
    real_replace = bridge_mod.atomic_replace_file

    def held_replace(*args: Any, **kwargs: Any) -> bytes:
        in_write.set()
        assert let_write_finish.wait(WAIT)
        return real_replace(*args, **kwargs)

    monkeypatch.setattr(bridge_mod, "atomic_replace_file", held_replace)
    done: dict[str, Any] = {}
    writer = threading.Thread(
        target=lambda: done.update(write=api.write_project_file(path_b, _doc("b"), token_b))
    )
    writer.start()
    assert in_write.wait(WAIT)
    try:
        assert api.project_lock_release(path_a, token_a) == {"released": True}
    finally:
        let_write_finish.set()
        writer.join(WAIT)
    assert done["write"]["ok"] is True


def test_a_release_gives_up_on_a_write_that_never_ends(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """It keeps the lock, and says so, rather than pull it from under the write."""
    api, path, token = _saved(tmp_path / "a.dwk")
    with api._writes:
        api._writing_to[path] = 1  # a write that is still running
    assert api._no_write_running(path, 0.0) is False
    monkeypatch.setattr(api, "_no_write_running", lambda _path: False)
    assert api.project_lock_release(path, token) == {
        "released": False,
        "error": "a save of this project is still running",
    }
    assert lockmod.read(path) is not None

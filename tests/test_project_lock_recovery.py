"""A lock file that no holder can own must not lock a project for good."""

from __future__ import annotations

import errno
import os
import threading
import time
from pathlib import Path

import pytest

from quantized import desktop_project_lock as lockmod
from quantized import desktop_project_lock_create as createmod


def _lock_file(path: Path) -> Path:
    return Path(f"{path}.lock")


@pytest.mark.parametrize("failing", ["write", "fsync"])
def test_a_failed_first_write_leaves_no_lock_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, failing: str
) -> None:
    project = tmp_path / "p.dwk"

    def full_disk(*_args: object) -> int:
        raise OSError(errno.ENOSPC, "No space left on device")

    with monkeypatch.context() as patch:
        patch.setattr(os, failing, full_disk)
        ok, record = lockmod.acquire(str(project), "a", now=time.time())

    assert not ok and isinstance(record, lockmod.UnverifiableLock)
    assert not _lock_file(project).exists()
    assert lockmod.acquire(str(project), "a", now=time.time())[0]


def test_a_short_write_still_produces_a_whole_record(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    project = tmp_path / "p.dwk"
    real_write = os.write

    def one_byte_at_a_time(fd: int, data: bytes) -> int:
        return real_write(fd, bytes(data[:1]))

    with monkeypatch.context() as patch:
        patch.setattr(os, "write", one_byte_at_a_time)
        ok, record = lockmod.acquire(str(project), "a", now=time.time())

    assert ok and lockmod.read(str(project)) == record


def test_an_old_empty_lock_file_is_reclaimed(tmp_path: Path) -> None:
    project = tmp_path / "p.dwk"
    _lock_file(project).write_bytes(b"")
    now = time.time()
    os.utime(_lock_file(project), (now - 3600, now - 3600))

    ok, record = lockmod.acquire(str(project), "b", now=now)

    assert ok and isinstance(record, lockmod.LockRecord)
    assert lockmod.read(str(project)) == record


def test_a_young_empty_lock_file_is_left_alone(tmp_path: Path) -> None:
    project = tmp_path / "p.dwk"
    _lock_file(project).write_bytes(b"")

    ok, record = lockmod.acquire(str(project), "b", now=time.time())

    assert not ok and isinstance(record, lockmod.UnverifiableLock)
    assert _lock_file(project).read_bytes() == b""


def test_an_old_corrupt_lock_file_is_still_refused(tmp_path: Path) -> None:
    project = tmp_path / "p.dwk"
    _lock_file(project).write_bytes(b"{nope")
    os.utime(_lock_file(project), (0, 0))

    assert not lockmod.acquire(str(project), "b", now=time.time())[0]
    assert _lock_file(project).read_bytes() == b"{nope"


@pytest.mark.parametrize(
    "content",
    [
        "[" * 200_000,
        '{"version": 1e999, "token": "t", "instance_id": "i", "hostname": "h",'
        ' "pid": 1, "acquired_at": 1, "heartbeat_at": 1}',
        '{"version": 1, "token": "t", "instance_id": "i", "hostname": "h",'
        f' "pid": 1, "acquired_at": {"9" * 400}, "heartbeat_at": 1}}',
    ],
    ids=["deeply-nested", "infinite-int", "oversized-number"],
)
def test_a_hostile_lock_file_is_reported_not_raised(tmp_path: Path, content: str) -> None:
    project = tmp_path / "p.dwk"
    _lock_file(project).write_text(content)

    assert isinstance(lockmod.read(str(project)), lockmod.UnverifiableLock)
    assert not lockmod.acquire(str(project), "b", now=time.time())[0]


def _race_a_paused_creator(
    project: Path,
    monkeypatch: pytest.MonkeyPatch,
    pause_at: tuple[object, str],
    *,
    creator_write_fails: bool = False,
) -> tuple[lockmod.CasResult, lockmod.CasResult]:
    """Forced order: creator A does O_EXCL and stops at `pause_at`; B then
    acquires with a clock 200 s ahead of the file's mtime (a skewed share),
    so A's empty file looks abandoned; only then does A continue."""
    reached, resume = threading.Event(), threading.Event()
    module, name = pause_at
    real = getattr(module, name)
    real_write = os.write

    def paused(*args: object) -> object:
        if threading.current_thread().name == "creator" and not reached.is_set():
            reached.set()
            assert resume.wait(30)
        return real(*args)

    def write(fd: int, data: bytes) -> int:
        if creator_write_fails and threading.current_thread().name == "creator":
            raise OSError(errno.EIO, "write failed")
        return real_write(fd, data)

    results: list[lockmod.CasResult] = []
    with monkeypatch.context() as patch:
        if creator_write_fails and name != "write":
            patch.setattr(os, "write", write)
        if creator_write_fails and name == "write":
            real = write
        patch.setattr(module, name, paused)
        creator = threading.Thread(
            name="creator",
            target=lambda: results.append(lockmod.acquire(str(project), "a", now=time.time())),
        )
        creator.start()
        assert reached.wait(30)
        second = lockmod.acquire(str(project), "b", now=time.time() + 200)
        resume.set()
        creator.join(30)
    return results[0], second


def test_a_live_creator_mid_write_is_not_reclaimed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    project = tmp_path / "p.dwk"

    first, second = _race_a_paused_creator(project, monkeypatch, (os, "write"))

    assert first[0] and not second[0]
    assert isinstance(second[1], lockmod.Contended)
    assert lockmod.read(str(project)) == first[1]


def test_a_creator_overtaken_before_it_locks_stands_down(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    project = tmp_path / "p.dwk"

    first, second = _race_a_paused_creator(
        project, monkeypatch, (createmod, "_acquire_os_lock")
    )

    assert second[0] and not first[0]
    assert lockmod.read(str(project)) == second[1]


@pytest.mark.parametrize("pause_at", [(os, "write"), (createmod, "_acquire_os_lock")])
def test_a_failing_creator_never_removes_someone_elses_lock(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, pause_at: tuple[object, str]
) -> None:
    project = tmp_path / "p.dwk"

    first, second = _race_a_paused_creator(
        project, monkeypatch, pause_at, creator_write_fails=True
    )

    assert not first[0]
    if second[0]:
        assert lockmod.read(str(project)) == second[1]
        assert not lockmod.acquire(str(project), "c", now=time.time())[0]
    else:
        assert not _lock_file(project).exists()

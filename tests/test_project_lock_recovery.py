"""A lock file that no holder can own must not lock a project for good."""

from __future__ import annotations

import errno
import os
import time
from pathlib import Path

import pytest

from quantized import desktop_project_lock as lockmod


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

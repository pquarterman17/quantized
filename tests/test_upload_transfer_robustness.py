"""Failure, cancellation and damaged-file cases of the upload cache and the
workbook-transfer store."""

from __future__ import annotations

import asyncio
import json
import threading
from pathlib import Path

import anyio
import pytest

from quantized.io import workbook_transfer_store as store_mod
from quantized.io.workbook_transfer_header import HEADER_BYTES, read_entry
from quantized.io.workbook_transfer_store import TransferStore
from quantized.routes import _uploadcache_fs as fs
from quantized.routes import workbook_transfer as route
from quantized.routes._uploadcache import UploadCache


def _store(root: Path) -> TransferStore:
    return TransferStore(root, min_package_bytes=1)


def _header(**over: str) -> bytes:
    fields = {"created_at": "1", "expires_at": "2", "size": "1", **over}
    body = ",".join(f'"{k}":{v}' for k, v in fields.items())
    text = (
        '{"format":"quantized-transfer-store","version":1,'
        f'{body},"token_sha256":"{"0" * 64}"}}'
    )
    return text.encode().ljust(HEADER_BYTES - 1) + b"\n"


@pytest.mark.parametrize(
    "over",
    [{"expires_at": "NaN"}, {"expires_at": "Infinity"}, {"created_at": "1" + "0" * 400}],
    ids=["nan", "infinity", "huge"],
)
def test_an_unusable_header_number_is_corrupt(tmp_path: Path, over: dict[str, str]) -> None:
    path = tmp_path / ("a" * 32 + ".qzxfer")
    path.write_bytes(_header(**over) + b"x")
    assert read_entry(path) == "corrupt"


def test_a_deeply_nested_header_is_not_a_crash(tmp_path: Path, monkeypatch) -> None:
    def too_deep(_text: str) -> object:
        raise RecursionError

    path = tmp_path / ("a" * 32 + ".qzxfer")
    path.write_bytes(_header() + b"x")
    monkeypatch.setattr(json, "loads", too_deep)
    assert read_entry(path) == "foreign"


def test_a_failed_write_in_put_leaves_no_temp_file(tmp_path: Path, monkeypatch) -> None:
    def full(self: store_mod.PendingPackage, chunk: bytes) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(store_mod.PendingPackage, "write", full)
    with pytest.raises(OSError, match="disk full"):
        _store(tmp_path).put(b"payload")
    assert list(tmp_path.iterdir()) == [] and not store_mod._IN_FLIGHT


def test_a_cancelled_upload_leaves_no_temp_file(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(route, "_store", lambda: _store(tmp_path))

    async def run() -> None:
        with anyio.CancelScope() as scope:

            class Request:
                headers: dict[str, str] = {}

                async def stream(self):
                    yield b"x" * 10
                    scope.cancel()
                    await anyio.lowlevel.checkpoint()

            await route.store_package(Request())  # type: ignore[arg-type]

    anyio.run(run)
    assert list(tmp_path.iterdir()) == [] and not store_mod._IN_FLIGHT


def test_cancel_while_the_temp_file_is_made_leaves_none(tmp_path: Path, monkeypatch) -> None:
    cache = UploadCache(tmp_path)
    entered, release = threading.Event(), threading.Event()
    real = cache._tmp_path

    def held() -> Path:
        entered.set()
        assert release.wait(10)
        return real()

    monkeypatch.setattr(cache, "_tmp_path", held)

    class Reader:
        async def read(self, size: int = -1) -> bytes:
            return b""

    async def run() -> None:
        task = asyncio.ensure_future(cache.stage_stream("p.opj", Reader()))
        assert await asyncio.to_thread(entered.wait, 10)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        release.set()
        rest = asyncio.all_tasks() - {asyncio.current_task()}
        await asyncio.gather(*rest)

    asyncio.run(run())  # shutdown joins the worker thread before returning
    assert not list(tmp_path.glob(f"{fs.TMP_PREFIX}*"))


@pytest.mark.parametrize(
    "text",
    ["[" * 100_000, '{"entries":{"%s":{"name":"a","size":1,"last_used":1%s}}}'],
    ids=["nested", "huge-number"],
)
def test_a_damaged_index_does_not_wedge_the_cache(tmp_path: Path, text: str) -> None:
    _, token = UploadCache(tmp_path).stage("a.opj", b"bytes")
    if "%s" in text:
        text = text % (token, "0" * 400)
    (tmp_path / fs.INDEX).write_text(text, "utf-8")
    assert UploadCache(tmp_path).resolve(token) is not None

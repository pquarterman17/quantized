"""An ``.opju`` import must scan each whole stream ONCE, however many figure
layers ask about it (complexity class, not wall time).

``Hc2 data.opju`` (16 MB, 196 layers) took ~245 s because the one-entry
whole-file memos were evicted by every ~30 KB packed-page stream a layer reads,
so ``_scan_headers`` ran ~500 times over the project and ``iter_opju_windows``
~840 times. These tests count calls of the expensive scans: a count that grows
with the number of layers is the regression, a timing bound would only be flaky.
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from opju_fixture import CELLS_END, cell_num, dataset, project
from quantized.io.origin_project import opju_blocks, tree_opju
from quantized.io.origin_project.opju_memo import clear_memos, import_scope, last_call
from test_io_origin_figures_opju import _opju_page_header


def _col(name: str, *vals: float) -> bytes:
    cells = b"".join(cell_num(v) for v in vals) + CELLS_END
    return dataset(name, cells, kind=0x61, total=len(vals), used=len(vals), size=10)


@pytest.fixture(autouse=True)
def _empty_memos() -> None:
    """Start each count from an empty memo, as a real import does (the memos are
    dropped when the last import scope ends). A unit test elsewhere in the same
    xdist worker may call a reader outside any scope and leave larger streams
    cached; the eviction rule then drops this file's small "project" stream
    every round (13 scans instead of 1, seen on CI shard 3/4)."""
    clear_memos()


def _streams() -> tuple[bytes, list[bytes]]:
    """One 'project' stream and several distinct small 'packed page' streams."""
    big = bytes(
        project(_col("Data_A", 1.0, 2.0), _col("Data_B", 3.0, 4.0), tail=_opju_page_header("Data"))
    )
    smalls = [
        bytes(project(_col(f"P{i}_A", float(i), 2.0), tail=_opju_page_header(f"P{i}")))
        for i in range(12)
    ]
    return big, smalls


def _count(monkeypatch: pytest.MonkeyPatch, module: Any, attr: str) -> list[int]:
    original: Callable[..., Any] = getattr(module, attr)
    calls: list[int] = []

    def counted(*a: Any, **k: Any) -> Any:
        calls.append(len(a[0]))
        return original(*a, **k)

    monkeypatch.setattr(module, attr, counted)
    return calls


def test_headers_of_the_project_stream_survive_interleaved_small_streams(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = _count(monkeypatch, opju_blocks, "_scan_headers")
    big, smalls = _streams()
    with import_scope():
        for small in smalls:  # what each figure layer does: project, page, project, page...
            opju_blocks.find_headers(big)
            opju_blocks.find_headers(small)
        opju_blocks.find_headers(big)
    assert calls.count(len(big)) == 1  # was once per layer
    assert len(calls) == 1 + len(smalls)  # each small stream still scanned once


def test_a_memoised_whole_file_table_survives_interleaved_small_streams() -> None:
    seen: list[int] = []

    @last_call
    def table(b: bytes, k: int) -> int:
        seen.append(len(b))
        return k

    big, smalls = _streams()
    with import_scope():
        for small in smalls:
            table(big, 1)
            table(small, 1)
    assert seen.count(len(big)) == 1


def test_a_memo_keys_on_every_input_it_depends_on() -> None:
    """Red-team: same bytes but a different extra argument, or equal-valued
    bytes that are a different object, must never be answered from the cache."""
    seen: list[tuple[int, int]] = []

    @last_call
    def table(b: bytes, k: int) -> int:
        seen.append((id(b), k))
        return k * 10 + len(b)

    big, smalls = _streams()
    twin = bytes(bytearray(big))  # equal value, different identity
    assert twin == big and twin is not big
    with import_scope():
        assert table(big, 1) == 1 * 10 + len(big)
        assert table(big, 2) == 2 * 10 + len(big)  # other argument: recomputed
        assert table(twin, 1) == 1 * 10 + len(big)  # other object: recomputed
        assert table(big, 1) == 1 * 10 + len(big)
        assert table(smalls[0], 1) == 10 + len(smalls[0])
    assert (id(big), 1) in seen and (id(twin), 1) in seen and (id(big), 2) in seen


def test_the_memo_is_bounded_and_keeps_the_largest_stream() -> None:
    big, smalls = _streams()
    with import_scope():
        for small in smalls:
            opju_blocks.find_headers(big)
            opju_blocks.find_headers(small)
        assert len(opju_blocks._scans) <= opju_blocks._SCAN_ENTRIES
        assert any(e[0] is big for e in opju_blocks._scans)
    assert not opju_blocks._scans  # released with the import


def test_window_headers_are_scanned_once_per_stream(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _count(monkeypatch, tree_opju, "_window_name")  # runs per header candidate
    big, smalls = _streams()
    with import_scope():
        first = tree_opju.iter_opju_windows(big)
        n_first = len(calls)
        for small in smalls:
            tree_opju.iter_opju_windows(small)
            assert tree_opju.iter_opju_windows(big) == first
        per_small = len(calls) - n_first
        for _ in range(5):
            tree_opju.iter_opju_windows(big)
        assert len(calls) - n_first == per_small  # big never rescanned
    # a caller that mutates its answer cannot poison the cache
    with import_scope():
        got = tree_opju.iter_opju_windows(big)
        got.clear()
        assert tree_opju.iter_opju_windows(big) == first


@pytest.mark.realdata
def test_hc2_import_scans_the_project_stream_a_bounded_number_of_times(
    corpus_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from quantized.routes import parsers

    path = corpus_dir / "origin" / "Hc2 data.opju"
    if not path.is_file():
        pytest.skip("Hc2 data.opju not in the corpus")
    calls = _count(monkeypatch, opju_blocks, "_scan_headers")
    parsers._import_with_books(path)
    biggest = max(calls)
    # Once per distinct whole-project stream (a handful), never once per layer
    # (was 497 scans, ~210 s). Small packed-page streams are separate and cheap.
    assert calls.count(biggest) <= 4, calls.count(biggest)

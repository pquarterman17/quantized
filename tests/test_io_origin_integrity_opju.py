"""An ``.opju`` that ends before its own header says it should is reported as incomplete.

``integrity.py`` reads the file length a CPYUA header records (measured over the local corpus) and,
like the ``.opj`` check, judges only header blocks it measured: any other reports
``checked: False`` rather than guessing.
"""

from __future__ import annotations

import struct

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.integrity import (
    _OPJU_SIZE_OFFSET,
    apply_container_integrity,
    container_integrity,
)

SIG, OFFSET = 3228303655, 172  # CPYUA 4.3811's block


def _stub(
    total: int, *, sig: int = SIG, offset: int = OFFSET, declared: int | None = None
) -> bytes:
    head = b"CPYUA 4.3811 188 W64 #\n" + struct.pack("<I", sig) + b"\x11"
    body = bytearray(total - len(head))
    struct.pack_into("<I", body, offset, total if declared is None else declared)
    return head + bytes(body)


def test_a_file_as_long_as_its_header_says_is_complete() -> None:
    got = container_integrity(_stub(4000), "opju")
    assert got["checked"] and got["complete"] is True and got["declared_bytes"] == 4000


def test_a_file_cut_short_is_incomplete_and_the_manifest_fails_closed() -> None:
    raw = _stub(4000)
    got = container_integrity(raw[:1500], "opju")
    assert got["checked"] and got["complete"] is False and got["declared_bytes"] == 4000
    manifest = {
        "version": 1, "container": "opju", "status": "best_effort", "graph_records_total": 0,
        "graph_records_actionable": 0, "graph_records_filtered": 0, "omissions": [],
        "filtered_figures": [], "preview_diagnostics": [],
    }
    out = apply_container_integrity(manifest, raw[:1500], "opju")  # type: ignore[arg-type]
    assert out["omissions"] == ["file_truncated"] and out["status"] == "unresolved"


def test_a_cut_inside_the_header_is_incomplete() -> None:
    assert container_integrity(_stub(4000)[:100], "opju")["complete"] is False


def test_longer_than_recorded_is_unverified_not_complete() -> None:
    got = container_integrity(_stub(4000, declared=3000), "opju")
    assert got["checked"] and got["complete"] is None


def test_an_unmeasured_header_is_never_judged() -> None:
    for raw in (
        _stub(4000, sig=123),  # a signature no corpus file has
        b"CPYUA 4.3811 188 W64 #\n",  # nothing after the header line
        b"CPYA 4.3811 188 #\n" + b"\0" * 200,  # not a CPYUA file at all
    ):
        got = container_integrity(raw, "opju")
        assert got["checked"] is False and got["complete"] is None


@pytest.mark.realdata
def test_realdata_every_corpus_opju_with_a_measured_header_reads_complete() -> None:
    root = origin_corpus_dir()
    files = [f for f in root.rglob("*.opju") if has_project(f)] if root.is_dir() else []
    if len(files) < 20:
        pytest.skip("the local Origin corpus is not here")
    checked = 0
    wrong: list[str] = []
    for f in files:
        got = container_integrity(f.read_bytes(), "opju")
        if got["checked"]:
            checked += 1
            if got["complete"] is not True:
                wrong.append(f"{f.name}: {got['detail']}")
    assert not wrong, wrong  # a false "incomplete" would cry wolf on a good file
    assert checked >= 400  # and the gate still covers the bulk of the corpus


@pytest.mark.realdata
def test_realdata_a_real_project_cut_in_three_is_reported_incomplete() -> None:
    src = origin_corpus_dir() / "Hc2 data.opju"
    if not has_project(src):
        pytest.skip("Hc2 data.opju not in the local corpus")
    raw = src.read_bytes()
    assert container_integrity(raw, "opju")["complete"] is True
    got = container_integrity(raw[: len(raw) // 3], "opju")
    assert got["complete"] is False and got["declared_bytes"] == len(raw)


def test_every_measured_offset_is_inside_a_plausible_header() -> None:
    assert all(100 < o < 400 for o in _OPJU_SIZE_OFFSET.values())

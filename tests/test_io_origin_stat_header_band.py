"""The header band's flag against the real corpus (F-1302, F-1480): the TOP X labels shown with the
Comments row is set on exactly mcm Graph124 and Graph125, and nowhere a band would be wrong."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_page_titles import opju_pages
from quantized.io.origin_project.opju_stat_labels import top_label_row

_DEGREE = "Degree of impact of single stock commission changes on final returns.opju"


def _pages(path: Path) -> dict[str, bytes]:
    b = path.read_bytes()
    pages = opju_pages(b)
    out: dict[str, bytes] = {}
    for i, (off, name) in enumerate(pages):
        out[name] = b[off : pages[i + 1][0] if i + 1 < len(pages) else len(b)]
    return out


@pytest.mark.realdata
def test_realdata_the_band_flag_is_on_exactly_two_pages_of_the_corpus(corpus_dir: Path) -> None:
    root = corpus_dir / "origin"
    files = [p for p in root.rglob("*.opju") if "generated" not in p.relative_to(root).parts]
    if not files:
        pytest.skip("no .opju corpus present")
    found: list[tuple[str, str]] = []
    for path in files:
        try:
            pages = _pages(path)
        except (OSError, ValueError):
            continue
        found += [(path.name, n) for n, region in pages.items() if top_label_row(region)]
    if any(name == _DEGREE for name, _ in found) or any(path.name == _DEGREE for path in files):
        assert sorted(found) == [(_DEGREE, "Graph124"), (_DEGREE, "Graph125")]
    else:
        pytest.skip("Degree of impact not present")


@pytest.mark.realdata
def test_realdata_a_hidden_row_and_the_nested_rows_carry_no_band(corpus_dir: Path) -> None:
    root = corpus_dir / "origin"
    degree = next(root.rglob(_DEGREE), None)
    if degree is None:
        pytest.skip("Degree of impact not present")
    pages = _pages(degree)
    assert top_label_row(pages["Graph1"]) is None
    assert top_label_row(pages["Graph10"]) is None  # byte 38 = 0x4b, the nested rows (type 11)
    overall = next(root.rglob("OverallError.opju"), None)
    if overall is not None:  # byte 38 = 0x03: the Comments row set, the labels hidden
        by_name = _pages(overall)
        for g in ("Graph6", "Graph7", "Graph8", "Graph9"):
            assert top_label_row(by_name[g]) is None

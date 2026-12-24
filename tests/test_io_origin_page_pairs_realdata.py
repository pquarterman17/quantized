"""F-1545: the pages whose double-Y pair plots different books, as the apply finds them.

The apply's own rule is ``lib/originPanelPairs.ts`` (``store/originApplyPagePairs.test.ts``). This
pins what the reader hands it: two layers on one frame, one X range, two Y ranges, several books,
and the region bands and the axis titles on the LOWER layer.
"""

from __future__ import annotations

import math
from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir

pytestmark = pytest.mark.realdata

# page: (lower layer, upper layer, books of the upper layer)
PAIRS = {
    "Graph14": (1, 2, 8),
    "Graph26": (3, 4, 2),
    "Graph27": (4, 5, 3),
    "Graph30": (9, 10, 8),
    "Graph33": (8, 9, 8),
    "Graph34": (2, 3, 8),
    "Graph40": (3, 4, 5),
    "CoMainFigMerged": (5, 6, 2),
}


def _same(a: dict[str, Any], b: dict[str, Any], axis: str) -> bool:
    return all(math.isclose(a[f"{axis}_{k}"], b[f"{axis}_{k}"]) for k in ("from", "to"))


def _books(f: dict[str, Any]) -> set[str]:
    return {c["book"] for c in f.get("curves") or []}


@pytest.fixture(scope="module")
def pages() -> dict[str, list[dict[str, Any]]]:
    path = origin_corpus_dir() / "PNR.opj"
    if not has_project(path):
        pytest.skip("PNR.opj not in the corpus")
    from quantized.routes.parsers import _import_with_books

    out: dict[str, list[dict[str, Any]]] = {}
    for f in _import_with_books(path)[0]["figures"]:
        out.setdefault(f["name"], []).append(f)
    return out


def _cross_book_pairs(layers: list[dict[str, Any]]) -> list[tuple[int, int]]:
    out = []
    for i, a in enumerate(layers):
        here = [b for b in layers if b["frame"] and b["frame"] == a["frame"]]
        if len(here) != 2 or here[0] is not a:
            continue
        b = here[1]
        books = _books(a) | _books(b)
        if _books(a) and _books(b) and _same(a, b, "x") and not _same(a, b, "y") and len(books) > 1:
            out.append((a["layer"], b["layer"]))
        assert layers.index(b) > i
    return out


def test_these_pages_and_no_others_have_a_cross_book_pair(pages: dict[str, Any]) -> None:
    found = {n: _cross_book_pairs(ls) for n, ls in pages.items() if len(ls) > 2}
    assert {n: p for n, p in found.items() if p} == {n: [v[:2]] for n, v in PAIRS.items()}


@pytest.mark.parametrize("name", PAIRS)
def test_the_lower_layer_carries_the_bands_and_the_titles(
    pages: dict[str, Any], name: str
) -> None:
    low_n, up_n, books = PAIRS[name]
    low, up = ({f["layer"]: f for f in pages[name]}[n] for n in (low_n, up_n))
    assert len(_books(up)) == books
    assert len(low["region_shades"]) >= 6 and not up.get("region_shades")
    assert low["x_title"] == "Z (nm)" and low["y_title"].startswith("Nuclear SLD")
    assert not up.get("x_title")

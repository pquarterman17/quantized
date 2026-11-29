"""Every graph page of a project reaches the import payload (``realdata``; ledger F-124).

Acceptance passes 19 and 20 reported ``PNR.opj`` Graph33 and
``MnN_Diffusion_PNR.opj`` Graph22 as missing from the library. They are not
dropped: the import carries them, and the Library tree lands collapsed, so a
count of figure rows in the DOM omits every page under a shut workbook
(``frontend/src/lib/libraryHierarchyEveryFigure.test.ts`` pins the other half).
Expectations are computed at run time from the file's own graph windows.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.figures import extract_figures
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opj_graph_windows import unrecovered_graph_windows

pytestmark = pytest.mark.realdata

_ROOT = origin_corpus_dir()


@pytest.mark.parametrize(
    ("stem", "page"), [("PNR.opj", "Graph33"), ("MnN_Diffusion_PNR.opj", "Graph22")]
)
def test_named_page_is_in_the_import_payload(stem: str, page: str) -> None:
    path: Path = _ROOT / stem
    if not has_project(path):
        pytest.skip(f"{stem} not available")
    raw = path.read_bytes()
    decoded = [f for f in extract_figures(raw) if f.get("name") == page]
    assert decoded, "the window decoder must find the page"
    ds, all_books = read_origin_project_all(path, raw=raw)
    figs, manifest = origin_figures_and_fidelity(
        raw, ".opj", drop_empty_library_books(all_books), primary=ds
    )
    got = [f for f in figs if f.get("name") == page]
    assert len(got) == len(decoded)  # every layer, none filtered
    assert not [g for g in manifest["filtered_figures"] if g["name"] == page]
    assert unrecovered_graph_windows(raw) == []

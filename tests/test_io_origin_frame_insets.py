"""The inset containment rule, importer half (``io/origin_project/opju_frame_insets.py``, F-265..F-267).

CI part: the shared wire fixture ``tests/fixtures/wire/inset_containment.json`` (frontend half:
``frontend/src/lib/originInsets.test.ts``) plus the per-layer view the histogram wiring uses.
Realdata part: ``SOP_meas``'s decoded frames, the expectation computed at run time by a direct
edge comparison.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_frame_insets import insets_of, layer_placement

FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "inset_containment.json").read_text("utf-8")
)


@pytest.mark.parametrize("case", FX["frames"], ids=lambda c: c["name"])
def test_the_rule_matches_the_shared_fixture(case: dict[str, Any]) -> None:
    assert insets_of(case["frames"]) == case["parents"]


def _f(left: int, top: int, right: int, bottom: int) -> dict[str, int]:
    return {"left": left, "top": top, "right": right, "bottom": bottom}


PARENT = _f(0, 0, 1000, 800)
INSET = _f(600, 400, 900, 700)


def test_the_per_layer_view_names_tiled_inset_and_refused() -> None:
    strip = _f(0, 900, 1000, 1100)
    assert [layer_placement([PARENT, strip, INSET], i) for i in range(3)] == [
        "refused",  # the parent holds another frame: only the inset's own question is answered
        "tiled",
        "inset",
    ]
    assert layer_placement([PARENT, strip], 0) == "tiled"
    assert layer_placement([PARENT, _f(800, 400, 1100, 700)], 1) == "refused"  # crosses an edge
    nested = [PARENT, _f(100, 100, 700, 600), _f(200, 200, 400, 400)]
    assert layer_placement(nested, 2) == "refused"  # inside two frames
    assert layer_placement(nested, 1) == "refused"  # holds one, and sits in one
    assert layer_placement([PARENT, None], 0) == "tiled"  # another layer's missing frame
    assert layer_placement([PARENT, None], 1) == "refused"  # its OWN missing frame
    assert layer_placement([PARENT, _f(0, 0, 1000, 0)], 1) == "refused"  # degenerate


def test_two_other_layers_that_overlap_do_not_refuse_this_one() -> None:
    """A double-Y pair shares one frame; the frontend merges it before it lays the page out, so a
    histogram strip beside it is still placeable (NEG: the strip itself overlapping is refused)."""
    pair = [PARENT, PARENT, _f(0, 900, 1000, 1100)]
    assert layer_placement(pair, 2) == "tiled"
    assert layer_placement(pair, 0) == "refused"
    assert layer_placement([PARENT, PARENT], 1) == "refused"


def test_a_page_unit_off_the_parent_is_not_contained() -> None:
    """No tolerance: a frame one unit past its parent is a partial overlap, never an inset."""
    assert insets_of([PARENT, _f(600, 400, 1001, 700)]) is None
    assert insets_of([PARENT, _f(600, 400, 1000, 700)]) == [None, 0]


# --- realdata: SOP_meas -------------------------------------------------------------------------


def _sop() -> Path:
    return (
        origin_corpus_dir()
        / "public/Techboyjohnny-98_SOP_measurement_SHAP/OriginPro file/SOP_meas.opju"
    )


def _brute(frames: list[dict[str, int]]) -> list[int | None]:
    """The containers by direct edge comparison, one expected parent per frame (a frame with
    exactly one container, which holds nothing)."""
    keys = ("left", "top", "right", "bottom")
    out: list[int | None] = []
    for i, f in enumerate(frames):
        holders = [
            j
            for j, g in enumerate(frames)
            if j != i
            and g["left"] <= f["left"]
            and g["top"] <= f["top"]
            and g["right"] >= f["right"]
            and g["bottom"] >= f["bottom"]
            and any(f[k] != g[k] for k in keys)
        ]
        out.append(holders[0] if len(holders) == 1 else None)
    return out


@pytest.mark.realdata
def test_sop_meas_insets_sit_where_the_frames_contain_them() -> None:
    path = _sop()
    if not has_project(path):
        pytest.skip("SOP_meas is local-only")
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    raw = path.read_bytes()
    primary, all_books = read_origin_project_all(path, raw=raw)
    books = drop_empty_library_books(all_books)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    pages: dict[str, list[dict[str, Any]]] = {}
    for f in figs:
        pages.setdefault(str(f["name"]), []).append(f)
    seen_insets = 0
    for name in ("Graph3", "Graph35", "Graph36", "fig_SOPvsHPPC_A123", "fig_CCCVerror"):
        layers = sorted(pages[name], key=lambda f: int(f["layer"]))
        frames = [f["frame"] for f in layers]
        parents = insets_of(frames)
        assert parents is not None, name  # every one of these pages is placeable
        assert parents == _brute(frames), name
        seen_insets += sum(p is not None for p in parents)
    assert seen_insets == 4 + 6  # layer 2 of four pages; layers 7 to 12 of fig_CCCVerror

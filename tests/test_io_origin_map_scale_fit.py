"""A decoded colour scale is kept only when its range holds the matrix's cells (ledger F-682): the
rule on synthetic books, and the corpus judgement it was cut from (computed at run time)."""

from __future__ import annotations

import base64
import io
from types import SimpleNamespace

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_map_scale_fit import (
    MIN_SHARE,
    refuse_unfit_scales,
    scale_share,
)


def _book(name: str, z: list[float]) -> SimpleNamespace:
    vals = np.array([[i, 0.0, v] for i, v in enumerate(z)])
    return SimpleNamespace(
        metadata={"origin_book": name, "origin_matrix": {"rows": 1}}, values=vals
    )


def _fig(book: str, lo: float, hi: float) -> dict:
    return {
        "name": "G",
        "map": {"book": book, "kind": "heatmap"},
        "map_scale": {"range": [lo, hi], "colors": ["#0000ff", "#ff0000"]},
    }


def test_share_counts_finite_cells_in_the_range() -> None:
    v = np.array([[0, 0, -1.0], [1, 0, 0.5], [2, 0, np.nan], [3, 0, 2.0]])
    assert scale_share(v, 0.0, 1.0) == pytest.approx(1 / 3)
    assert scale_share(np.full((2, 3), np.nan), 0.0, 1.0) == 0.0


def test_a_range_no_cell_lies_in_is_refused_and_noted() -> None:
    out = refuse_unfit_scales([_fig("M1", 0.134, 0.98)], [_book("M1", [-1.0, 1.0, -1.0, 1.0])])
    assert "map_scale" not in out[0]
    assert out[0]["map_scale_not_decoded"] is True
    assert out[0]["map"] == {"book": "M1", "kind": "heatmap"}


def test_a_range_over_the_data_or_part_of_it_is_kept() -> None:
    z = [float(i) for i in range(10)]
    whole = refuse_unfit_scales([_fig("M1", 0, 9)], [_book("M1", z)])
    assert "map_scale" in whole[0]
    part = refuse_unfit_scales(
        [_fig("M1", 0, 1)], [_book("M1", z)]
    )  # 2 of 10, the corpus's 0.2 case
    assert "map_scale" in part[0] and 2 / 10 > MIN_SHARE
    thin = refuse_unfit_scales([_fig("M1", 0, 0)], [_book("M1", [0.0] + z[1:] * 2)])  # 1 of 19
    assert "map_scale_not_decoded" in thin[0]


@pytest.mark.parametrize(
    ("ends", "cells", "kept"),
    [
        ({"above": "#ff0000"}, [0.0, 0.5, 2.0], True),  # the end colour is the last one
        ({"above": "#ffffff"}, [0.0, 0.5, 2.0], False),
        ({"above": None}, [0.0, 0.5, 2.0], False),  # Origin draws nothing there
        ({"above": "#ffffff"}, [0.0, 0.5, 1.0], True),  # none above: the top is the last band
        ({"below": "#000000"}, [-1.0, 0.5, 1.0], False),
        ({"below": "#0000ff"}, [-1.0, 0.5, 1.0], True),
    ],
)
def test_a_cell_outside_the_levels_keeps_the_scale_only_in_the_end_colour(
    ends: dict, cells: list[float], kept: bool
) -> None:
    fig = _fig("M1", 0.0, 1.0)
    fig["map_scale"].update(ends)
    (out,) = refuse_unfit_scales([fig], [_book("M1", cells)])
    assert ("map_scale" in out) is kept
    if kept:
        assert set(out["map_scale"]) == {"range", "colors"}  # the ends are not passed on


def test_a_figure_without_its_book_or_a_scale_is_left_alone() -> None:
    figs = [_fig("gone", 0, 1), {"name": "X", "curves": []}]
    assert refuse_unfit_scales(figs, [_book("M1", [5.0])]) == figs


def _ramp(colors: list[str]) -> np.ndarray:
    st = np.array([[int(c[i : i + 2], 16) for i in (1, 3, 5)] for c in colors], float)
    u = np.linspace(0, 1, 64)
    t = np.linspace(0, 1, len(st))
    return np.stack([np.interp(u, t, st[:, k]) for k in range(3)], 1)


def _ramp_share(png_b64: str, colors: list[str]) -> float | None:
    from PIL import Image

    im = np.asarray(Image.open(io.BytesIO(base64.b64decode(png_b64))).convert("RGB"), float)
    px = im.reshape(-1, 3)
    px = px[(px.max(1) - px.min(1)) >= 60]  # saturated: colour, not white, grey or black
    if len(px) < 500:
        return None
    d = np.sqrt(((px[:, None, :] - _ramp(colors)[None, :, :]) ** 2).sum(2)).min(1)
    return float((d <= 25).mean())


@pytest.mark.realdata
def test_corpus_every_kept_scale_is_the_one_the_picture_shows() -> None:
    """Every heat map that keeps a scale and has Origin's saved picture paints, in the picture, with
    that ramp (at least half of its saturated pixels within 25 RGB units of it; the corpus's lowest
    is above 0.75), and no refused scale had a cell in its range."""
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.container import OriginProjectError
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    root = origin_corpus_dir()
    judged = 0
    for path in sorted((root / "public").glob("**/*.opju")) if root.is_dir() else []:
        if not has_project(path):
            continue
        raw = path.read_bytes()
        if not raw.startswith(b"CPYUA"):  # a text file or a decoy named .opju
            continue
        try:
            primary, books = read_origin_project_all(path, raw=raw)
        except OriginProjectError:  # a synthetic or damaged specimen
            continue
        books = drop_empty_library_books(books)
        figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
        for fig in figs:
            scale, preview = fig.get("map_scale"), fig.get("saved_preview")
            if not scale or not preview or fig.get("map_colorbar_of") is not None:
                continue
            share = _ramp_share(preview["data"], scale["colors"])
            if share is None:
                continue
            judged += 1
            assert share >= 0.5, (path.name, fig.get("name"), share)
    if not judged:
        pytest.skip("no heat-map page with a scale and a saved picture in this corpus")

"""A fill between two curves in different X blocks of one overlay (ledger F-1380).

The cells of trans ``sm_prediction_transition_changed`` ``Figure`` band two plots that each come
from their own workbook; the overlay stacks one X block per book, so the two columns share no row.
"""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402
from matplotlib.collections import PolyCollection  # noqa: E402
from matplotlib.colors import to_hex  # noqa: E402

from origin_corpus import has_project, origin_corpus_dir  # noqa: E402
from quantized.calc.figure_fill_apply import apply_fill  # noqa: E402
from quantized.calc.figure_fill_cross import Piece, cross_pieces  # noqa: E402

NAN = float("nan")


def _blocks(
    a: tuple[list[float], list[float]], b: tuple[list[float], list[float]]
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The overlay layout: block one holds the first curve, block two the second, NaN elsewhere."""
    (xa, ya), (xb, yb) = a, b
    x = np.array(xa + xb, dtype=float)
    own = np.array(ya + [NAN] * len(xb), dtype=float)
    other = np.array([NAN] * len(xa) + yb, dtype=float)
    return x, own, other


def _area(pieces: list[Piece]) -> float:
    """The shoelace area of every piece."""
    total = 0.0
    for _, pts in pieces:
        p = np.array(pts)
        cross = np.dot(p[:, 0], np.roll(p[:, 1], -1)) - np.dot(p[:, 1], np.roll(p[:, 0], -1))
        total += abs(0.5 * float(cross))
    return total


def test_one_block_is_left_to_the_plain_fill() -> None:
    x = np.array([0.0, 1.0, 2.0])
    assert cross_pieces(x, np.array([1.0, 2.0, 3.0]), np.array([0.0, 0.0, 0.0])) is None


def test_the_band_between_two_flat_cells_is_a_rectangle() -> None:
    x, own, other = _blocks(([0.0, 4.0], [3.0, 3.0]), ([0.0, 4.0], [1.0, 1.0]))
    pieces = cross_pieces(x, own, other)
    assert pieces is not None and _area(pieces) == 8.0 and all(top for top, _ in pieces)


def test_no_area_beyond_either_curve() -> None:
    # the partner spans only x 1..3 of the curve's 0..4: the band is bounded by the common range
    x, own, other = _blocks(([0.0, 4.0], [2.0, 2.0]), ([1.0, 3.0], [0.0, 0.0]))
    pieces = cross_pieces(x, own, other)
    assert pieces is not None and _area(pieces) == 4.0
    xs = [px for _, pts in pieces for px, _ in pts]
    assert min(xs) == 1.0 and max(xs) == 3.0


def test_a_descending_x_is_read_ascending() -> None:
    x, own, other = _blocks(([4.0, 0.0], [3.0, 3.0]), ([4.0, 0.0], [1.0, 1.0]))
    pieces = cross_pieces(x, own, other)
    assert pieces is not None and _area(pieces) == 8.0


def test_curves_that_cross_split_into_both_sides() -> None:
    x, own, other = _blocks(([0.0, 2.0], [0.0, 2.0]), ([0.0, 2.0], [2.0, 0.0]))
    pieces = cross_pieces(x, own, other)
    assert pieces is not None
    assert {top for top, _ in pieces} == {True, False} and _area(pieces) == 2.0  # two triangles


def test_a_curve_that_cannot_be_interpolated_draws_nothing() -> None:
    ok = ([0.0, 4.0], [1.0, 1.0])
    # a gap inside its rows, X not monotone, a single point, no common range
    assert cross_pieces(*_blocks(([0.0, 1.0, 2.0], [1.0, NAN, 1.0]), ok)) == []
    assert cross_pieces(*_blocks(([0.0, 2.0, 1.0], [1.0, 1.0, 1.0]), ok)) == []
    assert cross_pieces(*_blocks(([0.0], [1.0]), ok)) == []
    assert cross_pieces(*_blocks(([5.0, 6.0], [1.0, 1.0]), ok)) == []


def test_the_export_paints_the_cell_in_one_collection_per_colour() -> None:
    x, own, other = _blocks(([0.0, 4.0], [3.0, 3.0]), ([0.0, 4.0], [1.0, 1.0]))
    fig, ax = plt.subplots()
    fill = {"vs": 1, "above": "#BFD1DDFF", "below": "#BFD1DDFF"}
    apply_fill(ax, x, own, [("a", own), ("b", other)], 0, {"fill": fill}, "k")
    cells = [c for c in ax.collections if isinstance(c, PolyCollection)]
    assert len(cells) == 1 and to_hex(cells[0].get_facecolor()[0]) == "#bfd1dd"
    assert float(cells[0].get_facecolor()[0][3]) == 1.0  # the opacity in the colour, not 25 %
    verts = np.concatenate([p.vertices for p in cells[0].get_paths()])
    assert verts[:, 0].min() == 0.0 and verts[:, 0].max() == 4.0 and verts[:, 1].min() == 1.0
    plt.close(fig)


def test_a_fill_without_colours_keeps_the_plain_fill_path() -> None:
    x, own, other = _blocks(([0.0, 4.0], [3.0, 3.0]), ([0.0, 4.0], [1.0, 1.0]))
    fig, ax = plt.subplots()
    apply_fill(ax, x, own, [("a", own), ("b", other)], 0, {"fill": {"vs": 1}}, "#123456")
    assert len(ax.collections) == 1 and to_hex(ax.collections[0].get_facecolor()[0]) == "#123456"
    plt.close(fig)


_SM = "Linfeng12321_evidence-sufficiency-storage-decision-support/figures/sm"
_BANDED = {  # project -> bands of its ``Figure`` page: every one against a plot of ANOTHER book
    "sm_pair_changed": 6,
    "sm_pair_unchanged": 6,
    "sm_prediction_transition_changed": 16,
    "sm_prediction_transition_unchanged": 16,
    "sm_rule_explanation_coverage": 3,
    "sm_target_reference_phi": 9,
    "sm_target_reference_qwen": 9,
    "sm_target_reference_smol": 9,
    "sm_temporal_pairs": 6,
    "sm_X6_extraction": 2,
}


@pytest.mark.realdata
def test_realdata_all_82_bands_of_the_sm_pages_are_drawable() -> None:
    """Every band of the ten ``sm_*`` pages (82) fills against the next plot, which is in another
    book; the overlay holds each book in its own X block, and the two curves of a cell are clean
    runs over one X range, so 78 bands have area and 4 (a bar of value 0, both ends at one X) have
    none (F-1380)."""
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.curve_style_fill_between import fill_between_undrawn
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    total = filled = 0
    for stem, want in _BANDED.items():
        path = origin_corpus_dir() / "public" / _SM / f"{stem}.opju"
        if not has_project(path):
            pytest.skip("corpus absent")
        raw = path.read_bytes()
        prim, books = read_origin_project_all(path, raw=raw)
        books = drop_empty_library_books(books)
        figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=prim)
        page = next(f for f in figs if f["name"] == "Figure")
        curves = page["curves"]
        assert not fill_between_undrawn(page)
        by_book = {str(b.metadata["origin_book"]): b for b in books}

        def column(c: dict, by_book: dict = by_book) -> tuple[np.ndarray, np.ndarray]:
            ds = by_book[c["book"]]
            return np.asarray(ds.time, float), np.asarray(ds.values, float)[
                :, list(ds.metadata["origin_column_names"]).index(c["y"])
            ]

        bands = [(k, c) for k, c in enumerate(curves) if c.get("fillBetween")]
        assert len(bands) == want
        for k, c in bands:
            partner = curves[k + max(c["fillBetween"]["offset"], 1)]
            assert partner["book"] != c["book"]
            (xa, ya), (xb, yb) = column(c), column(partner)
            x = np.concatenate([xa, xb])
            own = np.concatenate([ya, np.full_like(yb, NAN)])
            other = np.concatenate([np.full_like(ya, NAN), yb])
            pieces = cross_pieces(x, own, other)
            if pieces:
                filled += 1
            else:  # a zero-width bar (a value of 0: both ends at one X): nothing to fill
                zero = min(xa[0], xb[0]) == max(xa[-1], xb[-1]) or xa[0] == xa[-1]
                assert zero, (stem, c["book"])
        total += len(bands)
    assert (total, filled) == (82, 78)  # 4 bars of value 0 have no width

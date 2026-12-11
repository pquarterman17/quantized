"""Floating-column (207) and vector (218) plots drawn as data marks (ledger F-115, F-116).

Synthetic tests lock the rules (``opju_float_vector``); the ``realdata`` test
recomputes its expectations from the imported books at run time.
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from quantized.io.origin_project.opju_bar_kinds import PLOT_TYPE_NOT_DRAWN, apply_bar_kinds
from quantized.io.origin_project.opju_float_vector import (
    DATA_MARKS,
    apply_mark_modifiers,
    resolve_marks,
)
from quantized.io.origin_project.opju_plot_gates import PLOT_TYPE_OFF


def _book(name: str, x: list[float], cols: dict[str, list[float]], x_name: str = "A") -> Any:
    meta = {"origin_book": name, "origin_column_names": list(cols), "x_column_name": x_name}
    values = np.array(list(cols.values()), dtype=float).T
    return SimpleNamespace(metadata=meta, time=np.array(x, dtype=float), values=values)


_BOOK = _book(
    "Bk",
    [1, 2, 3],
    {"B": [1, 2, 3], "C": [0.9, 1.7, float("nan")], "D": [1.1, 2.3, 3.2], "E": [0.4, 0.6, 0.8]},
)


def _record(code: int) -> bytes:
    rec = bytearray(PLOT_TYPE_OFF + 300)
    rec[PLOT_TYPE_OFF] = code
    return bytes(rec)


def _float_curves(n: int = 2, width: str | None = "E") -> list[dict[str, Any]]:
    out = []
    for i in range(n):
        c: dict[str, Any] = {
            "book": "Bk",
            "x": "A",
            "y": "CD"[i % 2],
            "plotType": "floating",
            "plotGroup": "member" if i else "head",
        }
        if width:
            c["floatWidth"] = width
        out.append(c)
    return out


def _fig(curves: list[dict[str, Any]], **extra: Any) -> dict[str, Any]:
    return {
        "name": "Graph1",
        "layer": 1,
        "curves": curves,
        "legend_labels": [],
        "axes_exchanged": False,
        **extra,
    }


def test_modifiers_are_read_only_in_the_proven_shapes() -> None:
    c: dict[str, Any] = {"book": "Bk"}
    apply_mark_modifiers(c, [(39, "Bk_E")], _record(207))
    assert c["floatWidth"] == "E"
    for mods in ([(32, "Bk_E")], [(39, "Other_E")], [(39, "Bk_E"), (9, "Bk_C")]):
        d: dict[str, Any] = {"book": "Bk"}
        apply_mark_modifiers(d, mods, _record(207))
        assert "floatWidth" not in d
    v: dict[str, Any] = {"book": "Bk@3"}
    apply_mark_modifiers(v, [(14, "Bk_D@3"), (13, "Bk_C@3")], _record(218))
    assert (v["vectorX2"], v["vectorY2"]) == ("C", "D")
    w: dict[str, Any] = {"book": "Bk"}
    apply_mark_modifiers(w, [(13, "Bk_C")], _record(218))  # one end only
    assert "vectorX2" not in w
    apply_mark_modifiers(w, [(13, "Bk_C"), (14, "Bk_D")], _record(207))  # wrong kind
    assert "vectorX2" not in w


def test_a_floating_pair_is_one_rectangle_per_row_with_the_width_column() -> None:
    marks, drawn, gone = resolve_marks(_float_curves(), 1, [_BOOK])
    assert drawn == [0, 1] and gone == []
    # row 3 has no bottom: skipped, never guessed
    assert marks == [
        {"kind": "rect", "x1": 0.8, "y1": 0.9, "x2": 1.2, "y2": 1.1},
        {"kind": "rect", "x1": 1.7, "y1": 1.7, "x2": 2.3, "y2": 2.3},
    ]


@pytest.mark.parametrize(
    "case",
    ["three", "one", "two_pages", "no_group", "other_width", "bad_column"],
)
def test_floating_fails_closed(case: str) -> None:
    curves = _float_curves(3 if case == "three" else 1 if case == "one" else 2)
    layers = 2 if case == "two_pages" else 1
    if case == "no_group":
        curves[1]["plotGroup"] = "standalone"
    elif case == "other_width":
        curves[1]["floatWidth"] = "B"
    elif case == "bad_column":
        curves[0]["y"] = "Z"
    marks, drawn, gone = resolve_marks(curves, layers, [_BOOK])
    assert marks == [] and drawn == [] and gone == list(range(len(curves)))


def test_a_vector_with_known_columns_is_a_curve_of_arrows_not_marks() -> None:
    curve = {
        "book": "Bk",
        "x": "A",
        "y": "B",
        "plotType": "vector",
        "vectorX2": "D",
        "vectorY2": "E",
        "color": "#112233",
        "lineWidth": 0.2,
    }
    marks, drawn, gone = resolve_marks([curve], 1, [_BOOK])
    assert (marks, drawn, gone) == ([], [], [])  # it stays in `curves`, re-typed (item 55)
    assert curve["vector"] == {"x2": "D", "y2": "E"} and "plotType" not in curve
    skip = ("vectorY2", "vector")
    bare = {k: v for k, v in curve.items() if k not in skip} | {"plotType": "vector"}
    assert resolve_marks([bare], 1, [_BOOK]) == ([], [], [0])  # an end column is missing: left out
    again = {k: v for k, v in curve.items() if k not in ("vector",)} | {"plotType": "vector"}
    two = resolve_marks([again, dict(again)], 1, [_BOOK])
    assert two[0] == [] and two[2] == [0, 1]


def test_the_layer_pass_draws_marks_and_leaves_the_rest_out() -> None:
    plain = {"book": "Bk", "x": "A", "y": "B"}
    fig = _fig([plain, *_float_curves()])
    fig["legend_labels"] = ["one", "two", "three"]
    (out,) = apply_bar_kinds([fig], b"", [_BOOK])
    assert [c["y"] for c in out["curves"]] == ["B"] and len(out[DATA_MARKS]) == 2
    assert out["data_marks_not_decoded"] and out["legend_labels"] == ["one"]
    assert not out.get("curve_sheet_omitted")
    assert all("floatWidth" not in c and "plotGroup" not in c for c in out["curves"])
    # no width column but a modifier block (Graph26's shape): left out, as before
    modded = _float_curves(2, width=None)
    modded[0]["floatMods"] = True
    (gone,) = apply_bar_kinds([_fig(modded)], b"", [_BOOK])
    assert gone["curves"] == [] and DATA_MARKS not in gone
    assert [o["reason"] for o in gone["curve_sheet_omitted"]] == [PLOT_TYPE_NOT_DRAWN] * 2
    # an unauthenticated layer record (orientation unknown) leaves them out too
    (unknown,) = apply_bar_kinds([_fig(_float_curves(), axes_exchanged=None)], b"", [_BOOK])
    assert unknown["curves"] == [] and DATA_MARKS not in unknown
    assert [o["reason"] for o in unknown["curve_sheet_omitted"]] == [PLOT_TYPE_NOT_DRAWN] * 2
    # an exchanged-axes layer leaves them out whatever they prove
    (turned,) = apply_bar_kinds([_fig(_float_curves(), axes_exchanged=True)], b"", [_BOOK])
    assert turned["curves"] == [] and DATA_MARKS not in turned


def test_a_colour_field_layer_without_curves_does_not_count_as_a_panel() -> None:
    vec = {
        "book": "Bk",
        "x": "A",
        "y": "B",
        "plotType": "vector",
        "vectorX2": "D",
        "vectorY2": "E",
    }
    field = {"name": "Graph1", "layer": 1, "curves": [], "legend_labels": []}
    layer2 = {**_fig([vec]), "layer": 2}
    out = apply_bar_kinds([field, layer2], b"", [_BOOK])
    assert out[1]["curves"][0]["vector"] == {"x2": "D", "y2": "E"} and DATA_MARKS not in out[1]
    other = {**_fig([{"book": "Bk", "x": "A", "y": "C"}]), "layer": 1}
    out2 = apply_bar_kinds([other, layer2], b"", [_BOOK])  # a drawn sibling layer: a panel page
    assert DATA_MARKS not in out2[1] and out2[1]["curves"] == []


@pytest.mark.realdata
def test_realdata_error_blocks_and_vector_fields(corpus_dir: Path) -> None:
    """``Degree of impact`` Graph511 / 512 (error blocks) and ``30流场`` /
    ``50流场`` (XYXY vectors) draw as marks computed from the imported books;
    Graph26 (three floating plots) stays left out."""
    from test_io_origin_opju_pie import _figures_and_books, _one, _public

    root = _public(corpus_dir)
    figs, books = _figures_and_books(_one(root, "Degree of impact*.opju"))
    by = {f["name"]: f for f in figs}
    for name, wide in (("Graph511", "E"), ("Graph512", "H")):
        fig = by[name]
        (bk,) = [b for b in books if b.metadata["origin_book"] == name.replace("Graph", "Book")]
        names = list(bk.metadata["origin_column_names"])
        w = np.asarray(bk.values, dtype=float)[:, names.index(wide)]
        assert len(fig[DATA_MARKS]) == int(np.isfinite(w).sum()) > 1
        for m in fig[DATA_MARKS]:
            assert m["kind"] == "rect" and m["x2"] > m["x1"] and m["y2"] >= m["y1"]
        widths = sorted(round(m["x2"] - m["x1"], 9) for m in fig[DATA_MARKS])
        assert widths == sorted(round(float(v), 9) for v in w if np.isfinite(v))
    assert DATA_MARKS not in by["Graph26"] and by["Graph26"]["curves"] == []
    reasons = [o["reason"] for o in by["Graph26"]["curve_sheet_omitted"]]
    assert reasons == [PLOT_TYPE_NOT_DRAWN] * 3
    for stem in ("30流场.opju", "50流场.opju"):
        vf, vb = _figures_and_books(_one(root, stem))
        # the page's other layer (a sheet no worksheet owns) stays with a named reason (F-910)
        (fig,) = [f for f in vf if not f.get("curve_sheet_omitted")]
        (bk,) = [b for b in vb if b.metadata["origin_book"].startswith("Book1")]
        names = list(bk.metadata["origin_column_names"])
        cols = [np.asarray(bk.values, dtype=float)[:, names.index(n)] for n in ("B", "C", "D")]
        finite = np.isfinite(bk.time) & np.logical_and.reduce([np.isfinite(c) for c in cols])
        assert DATA_MARKS not in fig and int(finite.sum()) > 1  # item 55: a vector CURVE, no marks
        (vec,) = [c for c in fig["curves"] if "vector" in c]
        assert (vec["y"], vec["vector"]["x2"], vec["vector"]["y2"]) == ("B", "C", "D")
        # every arrow of this project is horizontal (end Y = start Y): the profile's shape
        assert np.array_equal(cols[0][finite], cols[2][finite])


# -- F-230: n floating plots, default width, painter order -------------------

_FLOAT4 = _book(
    "Fl",
    [1, 2, 3],
    {
        "B": [2.352, 2.834, 4.74],
        "C": [4.916, 2.432, 1.004],
        "D": [4.418, 2.041, 4.862],
        "E": [4.327, 2.888, 1.455],
    },
)


def _plain_floats(cols: str, book: str = "Fl") -> list[dict[str, Any]]:
    return [
        {
            "book": book,
            "x": "A",
            "y": c,
            "plotType": "floating",
            "plotGroup": "member" if i else "head",
        }
        for i, c in enumerate(cols)
    ]


def _bars(cols: str, book: Any = _FLOAT4) -> list[tuple[float, float, float, float]]:
    marks, drawn, gone = resolve_marks(_plain_floats(cols), 1, [book])
    assert gone == [] and drawn == list(range(len(cols)))
    return [(m["x1"], m["y1"], m["x2"], m["y2"]) for m in marks]


def test_two_plots_without_a_width_column_are_one_bar_per_row_at_80_percent() -> None:
    got = _bars("BC")
    assert got[0] == pytest.approx((0.6, 2.352, 1.4, 4.916))
    assert got[1] == pytest.approx((1.6, 2.432, 2.4, 2.834))  # either order of the ends
    assert got[2] == pytest.approx((2.6, 1.004, 3.4, 4.74))
    assert len(got) == 3


def test_a_later_floating_plot_covers_an_earlier_one_and_the_covered_part_is_not_emitted() -> None:
    # col_4 row 1 of the Origin specimen: 2.352..4.327 / 4.327..4.418 / 4.418..4.916
    row1 = np.array(sorted((y1, y2) for x1, y1, _, y2 in _bars("BCDE") if x1 < 1))
    np.testing.assert_allclose(row1, [(2.352, 4.327), (4.327, 4.418), (4.418, 4.916)])
    # row 3 of col_3 (B 4.74, C 1.004, D 4.862): D's bar covers C's, which covers B's
    marks = np.array([(y1, y2) for x1, y1, _, y2 in _bars("BCD") if x1 > 2])
    np.testing.assert_allclose(marks, [(1.004, 4.862)])


def test_default_width_floating_fails_closed() -> None:
    plots = _plain_floats("BCD")
    jumpy = _book("Fl", [1, 2, 4], {c: [1, 2, 3] for c in "BCD"})
    for curves, books in (
        ([{**c, "floatMods": True} for c in plots], [_FLOAT4]),  # a modifier block
        ([{**c, "floatWidth": "E"} for c in plots], [_FLOAT4]),
        ([dict(c, plotGroup="standalone") for c in plots], [_FLOAT4]),
        (plots, [jumpy]),  # a non-uniform X: the 0.8 is not proven there
        (_plain_floats("B"), [_FLOAT4]),
    ):
        assert resolve_marks(curves, 1, books)[0] == []
    assert resolve_marks(plots, 2, [_FLOAT4])[0] == []  # a multi-panel page


def test_a_floating_page_in_the_layer_pass_draws_and_a_floatbar_page_stays_out() -> None:
    (out,) = apply_bar_kinds([_fig(_plain_floats("BCD"))], b"", [_FLOAT4])
    assert out[DATA_MARKS] and out["curves"] == []
    assert all("floatMods" not in c for c in out["curves"])
    (bar,) = apply_bar_kinds([_fig(_plain_floats("BCD"), axes_exchanged=True)], b"", [_FLOAT4])
    assert bar["curves"] == [] and DATA_MARKS not in bar


# -- F-231: the arrowhead ----------------------------------------------------


def test_the_arrowhead_is_read_from_bytes_102_104_and_105() -> None:
    from quantized.io.origin_project.opju_float_vector import vector_head

    rec = bytearray(_record(218))
    rec[102], rec[104], rec[105] = 90, 60, 63
    assert vector_head(bytes(rec)) == {"length": 90.0, "angle": 60.0, "open": True}
    rec[102], rec[104], rec[105] = 65, 30, 62  # the XYXY specimen: closed
    assert vector_head(bytes(rec)) == {"length": 65.0, "angle": 30.0, "open": False}
    rec[105] = 254  # the corpus vector plots: bit 0 clear, closed
    assert vector_head(bytes(rec)) == {"length": 65.0, "angle": 30.0, "open": False}
    assert vector_head(bytes(50)) is None and vector_head(None) is None


def test_an_open_head_rides_on_the_vector_curve() -> None:
    rec = bytearray(_record(218))
    rec[102], rec[104], rec[105] = 45, 30, 63
    c: dict[str, Any] = {"book": "Bk", "x": "A", "y": "B"}
    apply_mark_modifiers(c, [(13, "Bk_D"), (14, "Bk_E")], bytes(rec))
    c["plotType"] = "vector"
    resolve_marks([c], 1, [_BOOK])
    # the length and angle units of the head are not proven: only "open" rides along
    assert c["vector"] == {"x2": "D", "y2": "E", "open": True}


def _specimen(family: str, variant: str) -> Path:
    import os

    root = os.environ.get("QZ_ORIGIN_SPECIMENS_W35")
    path = Path(root or "") / family / variant / "specimen.opju"
    if not root or not path.is_file():
        pytest.skip("QZ_ORIGIN_SPECIMENS_W35 (Origin-built variant specimens) not set")
    return path


@pytest.mark.realdata
@pytest.mark.parametrize("variant", ["col_2", "col_3", "col_4"])
def test_realdata_floating_specimens_cover_exactly_the_union_of_their_bars(variant: str) -> None:
    """Origin-built floating columns: per row the marks do not overlap, cover
    the union of the n - 1 consecutive-Y intervals, and are 0.8 of the X
    spacing wide (expectation computed from the imported book)."""
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    books, figs, _ = import_specimen(_specimen("floating", variant))
    (fig,) = figs
    (bk,) = books
    ys = np.asarray(bk.values, dtype=float)
    xs = np.asarray(bk.time, dtype=float)
    spacing = float(np.diff(xs)[0])
    marks = fig[DATA_MARKS]
    for i, x in enumerate(xs):
        row = [m for m in marks if abs((m["x1"] + m["x2"]) / 2 - x) < 1e-9]
        assert all(abs(m["x2"] - m["x1"] - 0.8 * spacing) < 1e-9 for m in row)
        spans = sorted((m["y1"], m["y2"]) for m in row)
        assert all(a[1] <= b[0] + 1e-12 for a, b in zip(spans, spans[1:], strict=False))
        iv = sorted((min(a, b), max(a, b)) for a, b in zip(ys[i], ys[i][1:], strict=False))
        union, end = 0.0, -np.inf
        for lo, hi in iv:
            union += max(0.0, hi - max(lo, end))
            end = max(end, hi)
        assert sum(q - p for p, q in spans) == pytest.approx(union)


@pytest.mark.realdata
def test_realdata_vector_specimens_arrows_and_head() -> None:
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from score_import import import_specimen

    books, figs, _ = import_specimen(_specimen("vector", "xyxy"))
    (fig,) = figs
    (bk,) = books
    names = list(bk.metadata["origin_column_names"])
    vals = np.asarray(bk.values, dtype=float)
    c, d = vals[:, names.index("C")], vals[:, names.index("D")]
    assert DATA_MARKS not in fig
    (curve,) = fig["curves"]
    # a closed head: no flag
    assert curve["vector"] == {"x2": "C", "y2": "D"} and "plotType" not in curve
    assert len(c) == len(d) == vals.shape[0]
    # XYAM (plot 208) is a length in points at an auto scale: left out
    books2, figs2, _ = import_specimen(_specimen("vector", "xyam"))
    assert DATA_MARKS not in figs2[0] and figs2[0]["curves"] == []

"""Function plots of an ``.opju`` layer are read as Origin draws them (F-1667, F-1668)."""

from __future__ import annotations

import math
import struct
from pathlib import Path
from types import SimpleNamespace

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import opju_function_plots as fp
from quantized.io.origin_project import opju_ordinal_ids as oi
from quantized.io.origin_project import opju_sheet_segments as segments
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable
from quantized.io.origin_project.opju_plot_numbers import Key, number_plots

ORIGIN_MISSING = -1.23456789e-300


def _header(points: int, first: float, step: float, formula: str) -> tuple[bytes, int, int]:
    """One stored function: its 147-byte header as literal runs, then its text."""
    raw = bytearray(147)
    struct.pack_into("<I", raw, 0x21, points)
    struct.pack_into("<2d", raw, 0x25, first, step)
    head = b"\x0a\x01" + b"\x7f" + bytes(raw[:127]) + b"\x14" + bytes(raw[127:])
    return head + b"\x00\x05\x01" + formula.encode() + b"\x00", 0, len(head)


@pytest.fixture
def stored(monkeypatch: pytest.MonkeyPatch):  # type: ignore[no-untyped-def]
    def make(*args: object) -> dict[int, fp.FunctionPlot]:
        b, start, end = _header(*args)  # type: ignore[arg-type]
        header = SimpleNamespace(name="F3", start=start, end=end)
        monkeypatch.setattr(fp, "find_headers", lambda _b: [header])
        return fp.function_plots(b)

    return make


def _curve(name: str = "F3") -> dict[str, object]:
    return {"book": fp.FUNCTION_BOOK, "x": "", "y": name, "color": "#FF0000"}


def _bound(fn: fp.FunctionPlot, x_range: fp.XRange | None) -> tuple[list, list]:  # type: ignore[type-arg]
    omitted: list[tuple[int, dict[str, str]]] = []
    return fp.bind_functions([_curve()], omitted, {1: fn}, x_range), omitted


def test_the_header_gives_the_points_the_x_and_the_formula(stored) -> None:  # type: ignore[no-untyped-def]
    assert stored(50, 2.0, 0.5, "0.9*x") == {1: fp.FunctionPlot("F3", "0.9*x", 50, 2.0, 0.5)}
    follows = stored(50, ORIGIN_MISSING, ORIGIN_MISSING, "x")[1]
    assert (follows.first, follows.step) == (None, None)


def test_a_function_with_its_own_x_ignores_the_layer() -> None:
    (c,), omitted = _bound(fp.FunctionPlot("F3", "2*x+1", 3, 1.0, 2.0), (0, 100, False))
    assert not omitted
    assert c["function"] == {"formula": "2*x+1", "x": [1, 3, 5], "y": [3, 7, 11]}
    assert (c["book"], c["x"], c["y"], c["color"]) == ("", "", "F3", "#FF0000")


def test_a_function_that_follows_the_layer_spans_it_on_a_linear_and_a_log_axis() -> None:
    fn = fp.FunctionPlot("F3", "x", 3, None, None)
    (c,), _ = _bound(fn, (0, 10, False))
    assert c["function"]["x"] == [0, 5, 10]
    (c,), _ = _bound(fn, (1, 100, True))
    assert c["function"]["x"] == pytest.approx([1, 10, 100])


def test_a_point_with_no_value_is_a_gap() -> None:
    (c,), _ = _bound(fp.FunctionPlot("F3", "sqrt(x)", 3, -1.0, 1.0), None)
    assert c["function"]["y"] == [None, 0, 1]


@pytest.mark.parametrize(
    ("formula", "points", "x_range"),
    [
        ("A*x", 3, (0, 1, False)),  # a name Origin fills in and the file does not
        ("log(x)", 3, (1, 2, False)),  # Origin's log is base 10, the evaluator's is not
        ("-x^2", 3, (0, 1, False)),  # the sign binds another way
        ("x%2", 3, (0, 1, False)),
        ("x", 1, (0, 1, False)),
        ("x", 3, None),  # follows an axis that is neither linear nor log10
        ("x", 3, (0, 10, True)),  # a log axis from zero
    ],
)
def test_what_is_not_read_as_origin_reads_it_is_left_out_and_said(
    formula: str, points: int, x_range: fp.XRange | None
) -> None:
    drawn, omitted = _bound(fp.FunctionPlot("F3", formula, points, None, None), x_range)
    assert drawn == []
    assert [n["reason"] for _, n in omitted] == [fp.FUNCTION_NOT_READ]
    assert omitted[0][1]["y"] == "F3" and omitted[0][1]["recorded"] == formula


@pytest.mark.parametrize("hidden", [(), (0,), (0, 1), (3,)])
def test_an_unread_function_is_left_out_at_its_place_among_all_plots(
    hidden: tuple[int, ...],
) -> None:
    """Counted among the curves still there, it took the caption of a drawn one after a plot that
    was already left out (review of F-1667)."""
    names = [("Book1", "B"), ("Book1", "C"), (fp.FUNCTION_BOOK, "F3"), ("Book1", "D")]
    omitted = [(i, {"book": names[i][0], "y": names[i][1], "reason": "hidden"}) for i in hidden]
    kept = [{"book": b, "x": "", "y": y} for i, (b, y) in enumerate(names) if i not in hidden]
    fn = fp.FunctionPlot("F3", "sin(q)", 3, 0.0, 1.0)
    curves = fp.bind_functions(kept, omitted, {9: fn}, None)
    assert [i for i, _ in omitted] == [*hidden, 2]
    plots = [Key((b, y, "")) for b, y in names]
    captions = ["one", "two", "the function", "four"]
    got = number_plots(plots, omitted, captions, curves)
    drawn = [i for i in (0, 1, 3) if i not in hidden]
    assert got.labels == [captions[i] for i in drawn]


def test_every_header_takes_an_id_also_one_that_is_no_column(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """F-1668: a function plot between two columns moves the ids after it on by one."""
    names = ["Book1_A", "F3", "Book1_B"]
    heads = [SimpleNamespace(name=n, is_column=n != "F3") for n in names]
    monkeypatch.setattr(oi, "find_headers", lambda _b: heads)
    fn = fp.FunctionPlot("F3", "x", 3, None, None)
    monkeypatch.setattr(oi, "function_plots", lambda _b: {2: fn})

    def table(second: int) -> ColumnIdTable:
        ids = {1: ("Book1", "A"), second: ("Book1", "B")}
        return ColumnIdTable(ids, {}, {}, frozenset({"Book1"}))

    assert oi.proven_functions(b"", table(3)) == {2: fn}
    assert oi.proven_functions(b"", table(2)) == {}  # NEG: the recorded ids count columns only


def _projects() -> list[Path]:
    root = origin_corpus_dir()
    names = ("SOP_meas.opju", "ResourceRatio.opju")
    return [p for p in sorted(root.rglob("*.opju")) if p.name in names and has_project(p)]


@pytest.mark.realdata
def test_corpus_functions_follow_their_formula_and_their_layer() -> None:
    paths = _projects()
    if not paths:
        pytest.skip("Origin corpus not available")
    drawn = 0
    for path in paths:
        b = path.read_bytes()
        stored = {f.name: f for f in fp.function_plots(b).values()}
        for fig in extract_figures_opju(b, row_windows=True):
            for c in fig["curves"]:
                if "function" not in c:
                    assert c["book"], (path.name, fig["name"], c)
                    continue
                drawn += 1
                fn, got = stored[c["y"]], c["function"]
                assert len(got["x"]) == len(got["y"]) == fn.points
                if fn.first is None:
                    ends = (got["x"][0], got["x"][-1])
                    assert ends == pytest.approx((fig["x_from"], fig["x_to"]))
                assert any(v is not None and math.isfinite(v) for v in got["y"])
    assert drawn > 0


def test_a_sheet_no_other_signal_places_is_named_by_the_header_at_its_place(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """F-1670: ``Book1_B@3`` says the sheet; a file whose ids are not proven says nothing."""
    names = ["Book1_A", "Book1_B", "Book1_A@3", "Book1_B@3"]
    monkeypatch.setattr(oi, "find_headers", lambda _b: [SimpleNamespace(name=n) for n in names])
    cols = {1: ("Book1", "A"), 2: ("Book1", "B"), 3: ("Book1", "A"), 4: ("Book1", "B")}
    table = ColumnIdTable(cols, {}, {}, frozenset({"Book1"}))
    off = {1: "Book1", 2: "", 3: "Book1@3", 4: "", 9: ""}
    assert oi.sheets_by_place(b"", table, off) == {2: "Book1", 4: "Book1@3"}
    moved = table._replace(ids={**cols, 1: ("Book1", "C")})
    assert oi.sheets_by_place(b"", moved, off) == {}  # NEG


@pytest.mark.realdata
def test_corpus_header_names_agree_with_every_sheet_another_signal_places() -> None:
    from quantized.io.origin_project.opju_blocks import find_headers
    from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
    from quantized.io.origin_project.opju_sheet_signals import sheet_map

    names = ("likelihood_profile.opju", "SOP_meas.opju", "cleaned_data.opju")
    paths = [p for p in sorted(origin_corpus_dir().rglob("*.opju")) if p.name in names]
    if not [p for p in paths if has_project(p)]:
        pytest.skip("Origin corpus not available")
    placed = 0
    for path in paths:
        b = path.read_bytes()
        table = column_id_table(b, opju_pages(b))
        off, _gates = sheet_map(b, table)
        heads = find_headers(b)
        for cid, sheet in off.items():
            if sheet:
                placed += 1
                book, _, at = heads[cid - 1].name.partition("@")
                key = book.rpartition("_")[0] + (f"@{at}" if at else "")
                assert key.casefold() == sheet.casefold(), (path.name, cid)
    assert placed > 100


def test_a_header_name_never_outvotes_another_signal(monkeypatch: pytest.MonkeyPatch) -> None:
    """F-1670: a signal naming another sheet, or two disagreeing ones, leaves the id unknown."""
    cols = {1: ("Book1", "A"), 2: ("Book1", "B")}
    table = ColumnIdTable(cols, {}, {}, frozenset({"Book1"}))
    monkeypatch.setattr(segments, "sheets_by_place", lambda *_a: {2: "Book1@3"})

    def placed(named: set[str], off: dict[int, str]) -> dict[int, str]:
        monkeypatch.setattr(segments, "sheets_signals_name", lambda *_a: {2: named})
        return segments._uncontested(b"", table, off)

    off = {1: "Book1", 2: ""}
    assert placed(set(), off) == {2: "Book1@3"}
    assert placed({"Book1@3"}, off) == {2: "Book1@3"}
    assert placed({"Book1"}, off) == {}  # NEG
    assert placed({"Book1", "Book1@3"}, off) == {}  # NEG
    table = table._replace(ids={**cols, 5: ("Book1", "B")})
    assert placed(set(), {**off, 5: "Book1@3"}) == {}  # NEG: the name is taken on that sheet

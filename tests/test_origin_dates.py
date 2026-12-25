"""An Origin date column opens as dates (F-781 to F-783): ``io/origin_dates.py``.

The synthetic tests build the general shapes; the ``realdata`` ones judge the local corpus.
"""

from __future__ import annotations

import datetime as dt
import shutil
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from origin_corpus import has_project, origin_corpus_dir
from quantized.app import app
from quantized.datastruct import DataStruct
from quantized.io import origin_dates as od
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_second_axis import split_second_axis
from quantized.io.origin_project.writer import opj_bytes
from quantized.io.origin_project.writer_dates import dated_columns, origin_numbers
from quantized.routes import _bookcache

FRAME = {"left": 0, "top": 0, "right": 100, "bottom": 100}
client = TestClient(app)
DAY0 = 2461041.0  # 2026-01-01 00:00 as an Origin day number


@pytest.fixture(autouse=True)
def _clear_bookcache():
    _bookcache._cache.clear()
    yield
    _bookcache._cache.clear()


def _book(
    name: str = "B1",
    days: list[float] | None = None,
    kinds: dict[str, str] | None = None,
    **meta: Any,
) -> DataStruct:
    """A book: X = A (a date column), channels B (numbers) and C (a second date column)."""
    d = np.array(days if days is not None else [DAY0, DAY0 + 1.5, DAY0 + 2.0])
    formats = {
        c: {"kind": k, "unit": "origin_day_number" if k == "datetime" else "days"}
        for c, k in (kinds if kinds is not None else {"A": "datetime", "C": "datetime"}).items()
    }
    return DataStruct(
        time=d,
        values=np.column_stack([np.array([1.0, 2.0, 3.0]), d + 0.25]),
        labels=["temp", "when"],
        units=["K", ""],
        metadata={
            "origin_book": name,
            "x_column_name": "A",
            "x_column_recovered": True,
            "origin_column_names": ["B", "C"],
            "origin_column_formats": formats,
            **meta,
        },
    )


def _fig(name: str = "Graph1", x: str = "A", y: str = "B", **extra: Any) -> dict[str, Any]:
    return {
        "name": name,
        "layer": 1,
        "x_from": DAY0 - 1,
        "x_to": DAY0 + 3,
        "x_step": 1.0,
        "y_from": 0.0,
        "y_to": 4.0,
        "x_log": False,
        "y_log": False,
        "annotations": [],
        "curves": [{"book": "B1", "x": x, "y": y, "style": "line", "color": "#FF0000"}],
        **extra,
    }


def _run(book: DataStruct, figs: list[dict[str, Any]]) -> od.Converted:
    return od.convert_project(b"", ".opj", book, [book], figs)


def _stamp(c: od.Converted) -> dict[str, Any]:
    return c.books[0].metadata[od.RULE_KEY]


def test_a_date_column_becomes_epoch_seconds_and_its_page_moves_with_it() -> None:
    c = _run(_book(), [_fig(annotation_marks=[{"text": "t", "x": DAY0 + 1, "y": 2.0}])])
    b = c.books[0]
    assert b.time[0] == 1767225600.0  # 2026-01-01T00:00:00Z
    assert b.time[1] == 1767225600.0 + 1.5 * 86400
    assert b.values[0, 1] == 1767225600.0 + 0.25 * 86400  # the second date column too
    assert list(b.values[:, 0]) == [1.0, 2.0, 3.0]  # a number column is untouched
    assert b.metadata["time_is_datetime"] is True and b.metadata["time_columns"] == {
        "when": "datetime"
    }
    assert _stamp(c) == {"converted": ["A", "C"], "kept": {}}
    f = c.figures[0]
    assert (f["x_from"], f["x_to"]) == (1767225600.0 - 86400, 1767225600.0 + 3 * 86400)
    assert f["x_step"] == 86400.0  # a step is a difference: no epoch
    assert (f["y_from"], f["y_to"]) == (0.0, 4.0)  # the number axis is not touched
    assert (
        f["annotation_marks"][0]["x"] == 1767225600.0 + 86400
        and f["annotation_marks"][0]["y"] == 2.0
    )
    assert c.notes == []


def test_the_converted_axis_draws_where_the_day_numbers_did() -> None:
    """Every datum sits at the same fraction of the axis before and after."""
    book, fig = _book(), _fig()
    c = _run(book, [fig])
    for old, new in zip(book.time, c.books[0].time, strict=True):
        before = (old - fig["x_from"]) / (fig["x_to"] - fig["x_from"])
        after = (new - c.figures[0]["x_from"]) / (c.figures[0]["x_to"] - c.figures[0]["x_from"])
        assert after == pytest.approx(before, abs=1e-12)


def test_a_time_column_is_seconds_since_midnight() -> None:
    book = _book(kinds={"C": "time"}, days=[1.0, 2.0, 3.0])
    book = DataStruct(
        time=book.time,
        values=np.column_stack([np.array([1.0, 2.0, 3.0]), np.array([0.5, 0.25, 0.0])]),
        labels=book.labels,
        units=book.units,
        metadata=book.metadata,
    )
    c = _run(book, [])
    assert list(c.books[0].values[:, 1]) == [43200.0, 21600.0, 0.0]
    assert c.books[0].metadata["time_columns"] == {"when": "clock"}
    assert list(c.books[0].time) == [1.0, 2.0, 3.0]  # the X is no time column here


@pytest.mark.parametrize(
    ("days", "kind"),
    [([-0.001, 0.001, 0.0], "datetime"), ([1.0, 2.0, 3.0], "datetime"), ([0.1, 1.5, 0.2], "time")],
)
def test_numbers_that_are_not_of_that_epoch_are_refused(days: list[float], kind: str) -> None:
    book = _book(days=days, kinds={"A": kind})
    c = _run(book, [])
    assert np.array_equal(c.books[0].time, book.time)
    assert "A" in _stamp(c)["kept"] and "time_is_datetime" not in c.books[0].metadata
    assert any("column A stays Origin day numbers" in n for n in c.notes)


def test_month_and_weekday_columns_are_never_converted() -> None:
    book = _book(kinds={"A": "month", "C": "day_of_week"}, days=[1.0, 2.0, 3.0])
    c = _run(book, [])
    assert np.array_equal(c.books[0].time, book.time)
    assert _stamp(c) == {"converted": [], "kept": {}}


def test_a_page_with_a_date_and_a_number_on_one_axis_is_left_whole() -> None:
    book = _book(kinds={"A": "datetime"})
    both = _fig()
    both["curves"].append({"book": "B1", "x": "C", "y": "B", "style": "line"})  # C: a number here
    c = _run(book, [both, _fig("Other")])
    assert np.array_equal(c.books[0].time, book.time)  # the column is the same for every page
    assert [f["x_from"] for f in c.figures] == [DAY0 - 1, DAY0 - 1]
    assert any("page Graph1 is left as it was" in n for n in c.notes)


def test_a_column_stays_raw_when_any_page_of_it_cannot_convert() -> None:
    bad = _fig("Bad", yOffset=None)
    bad["curves"][0]["yOffset"] = 3.0  # an offset in data units on the Y axis: not converted
    bad["curves"][0]["style"] = "line"
    c = _run(_book(), [_fig(), bad])
    assert _stamp(c)["converted"] == ["C"] or _stamp(c)["converted"] == []
    assert "A" in _stamp(c)["kept"]
    assert c.figures[0]["x_from"] == DAY0 - 1  # the good page waits too: one set of numbers


def test_a_figure_key_that_is_not_understood_leaves_the_page() -> None:
    c = _run(_book(), [_fig(bin_x={"width": 1.0, "start": 0.0})])
    assert "A" in _stamp(c)["kept"] and c.figures[0]["x_to"] == DAY0 + 3
    c2 = _run(_book(), [_fig(x_log=True)])
    assert "A" in _stamp(c2)["kept"]  # a log axis over dates


def test_tick_facts_do_not_keep_a_date_page_from_converting() -> None:
    """Minor counts and opposite sides carry no axis units (F-1110, F-1111): the page converts."""
    fig = _fig(minor_ticks={"x": 1}, tick_sides={"x": {"ticks": False}}, tick_marks={})
    c = _run(_book(), [fig])
    assert c.figures[0]["x_from"] == 1767225600.0 - 86400
    assert c.figures[0]["minor_ticks"] == {"x": 1}
    assert c.notes == []


def test_a_sheet_that_keeps_numbers_of_the_column_is_refused() -> None:
    c = _run(_book(origin_worksheet_filter={"column": "A"}), [])
    assert _stamp(c)["converted"] == []


def test_a_value_column_whose_label_is_shared_is_refused() -> None:
    """``time_columns`` is keyed by label: a second column of it would read as a date too."""
    c = _run(_book(origin_column_labels=["when", "when"]), [])
    assert _stamp(c)["converted"] == ["A"] and "label is not unique" in _stamp(c)["kept"]["C"]
    assert "time_columns" not in c.books[0].metadata and list(c.books[0].values[:, 1]) != []
    again = _run(_book(origin_column_labels=["temp", "when"], x_column_long="when"), [])
    assert "C" in _stamp(again)["kept"]  # the X is called "when" too
    assert _stamp(_run(_book(origin_column_labels=["temp", "when"]), []))["converted"] == ["A", "C"]


def test_a_book_with_no_date_column_is_unchanged_but_stamped() -> None:
    plain = _book(kinds={})
    c = _run(plain, [_fig()])
    assert np.array_equal(c.books[0].time, plain.time)
    assert np.array_equal(c.books[0].values, plain.values)
    assert c.figures == [_fig()]
    assert _stamp(c) == {"converted": [], "kept": {}}


def test_the_opj_export_writes_day_numbers_back_to_the_second() -> None:
    c = _run(_book(), [])
    ds = c.books[0]
    assert dated_columns(ds) == ["X", "when"]
    nums = origin_numbers(ds)
    assert np.allclose(nums[0], [DAY0, DAY0 + 1.5, DAY0 + 2.0], atol=1e-9, rtol=0)
    assert np.array_equal(nums[1], ds.values[:, 0])  # numbers stay
    assert np.allclose(nums[2], np.array([DAY0, DAY0 + 1.5, DAY0 + 2.0]) + 0.25, atol=1e-9, rtol=0)
    # and the file the writer makes reads back as the same day numbers
    from quantized.io.origin_project import read_origin_books  # noqa: PLC0415

    blob = opj_bytes([ds])
    p = Path(__file__).parent / "__od_tmp.opj"
    p.write_bytes(blob)
    try:
        (back,) = read_origin_books(p)
    finally:
        p.unlink()
    assert np.allclose(back.time, [DAY0, DAY0 + 1.5, DAY0 + 2.0], atol=1e-9, rtol=0)
    # The Format is written as Origin writes it (F-809): the date and clock columns read back as
    # calendar columns, the number column does not. (The nibble alone emptied the cells in
    # Origin 2026b; the whole byte pattern shows the dates: ``date_format_oracle.py``.)
    fmts = back.metadata.get("origin_column_formats") or {}
    assert fmts.get("A", {}).get("kind") == "datetime"
    assert fmts.get("C", {}).get("kind") == "datetime"
    assert "B" not in fmts


def test_the_opj_property_block_of_a_date_is_what_origin_writes() -> None:
    from quantized.io.origin_project.writer_blocks import col_header, prop_block  # noqa: PLC0415

    plain = prop_block(3, "B", 0, 1, end=3)
    date = prop_block(3, "B", 0, 1, 1, fmt=3, pattern=10, end=3)
    assert (plain[30], plain[31], plain[37], plain[38]) == (9, 0, 0x21, 0x61)
    # Origin's own Date column (DateTimeColumns.opj and the .opju specimens): 03 0a, 01, 60
    assert (date[30], date[31], date[37], date[38]) == (3, 10, 0x01, 0x60)
    assert {i for i in range(519) if plain[i] != date[i]} == {30, 31, 37, 38}
    # the dataset header holds bare float64 cells, 8 bytes a row (kind 0), not Text & Numeric rows
    h = col_header("Dates_A", 3, 1, real=True)
    assert (h[0x16], h[0x17] & 0x0F, h[0x3D]) == (h[0x16] & 0xDF, 0, 8)
    assert col_header("Dates_A", 3, 1)[0x3D] == 10


def test_a_non_date_dataset_exports_exactly_as_before() -> None:
    ds = DataStruct(
        time=np.array([1.0, 2.0]),
        values=np.array([[3.0], [4.0]]),
        labels=["a"],
        units=[""],
        metadata={"time_columns": {"a": "other"}},
    )
    assert dated_columns(ds) == []
    assert all(
        np.array_equal(a, b)
        for a, b in zip(origin_numbers(ds), [ds.time, ds.values[:, 0]], strict=True)
    )


# ---- the local corpus ----------------------------------------------------------------------------

_CORPUS = origin_corpus_dir()
_TEST_FILES = "public/Altaxo_LibOriginCSharp/LibOriginCSharpTests/Serialization/Origin/TestFiles"
real = pytest.mark.realdata


def _project(rel: str) -> tuple[bytes, str, DataStruct, list[DataStruct], list[dict[str, Any]]]:
    p = _CORPUS / rel
    raw = p.read_bytes()
    prim, books = read_origin_project_all(p, raw=raw)
    books = drop_empty_library_books(books)
    figs, _ = origin_figures_and_fidelity(raw, p.suffix.lower(), books, primary=prim)
    return raw, p.suffix.lower(), prim, books, figs


@real
@pytest.mark.skipif(
    not has_project(_CORPUS / "generated/line/dates/specimen.opju"), reason="no specimen"
)
def test_the_date_specimen_page_opens_on_dates_and_draws_the_same() -> None:
    raw, sfx, prim, books, figs = _project("generated/line/dates/specimen.opju")
    c = od.convert_project(raw, sfx, prim, books, figs)
    (book,) = [b for b in c.books if b.metadata["origin_book"] == "Dates"]
    assert dt.datetime.fromtimestamp(book.time[0], dt.UTC) == dt.datetime(2026, 1, 1, tzinfo=dt.UTC)
    assert book.metadata["time_is_datetime"] is True
    old, new = figs[0], c.figures[0]
    for k, v in (("x_from", old["x_from"]), ("x_to", old["x_to"])):
        assert new[k] == round((v - 2440587.0) * 86400, 4)
    assert new["x_step"] == old["x_step"] * 86400


@real
@pytest.mark.skipif(
    not has_project(_CORPUS / f"{_TEST_FILES}/DateTimeColumns.opj"), reason="no Altaxo files"
)
def test_every_altaxo_date_and_time_fact_holds_after_the_conversion() -> None:
    """Altaxo's own assertions (the oracle of the format hint) judged on the CONVERTED numbers."""
    import importlib.util  # noqa: PLC0415

    spec = importlib.util.spec_from_file_location(
        "_altaxo", Path(__file__).parent / "test_io_origin_opj_corpus.py"
    )
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    checked = 0
    for project, facts in mod._altaxo_expectations().items():
        if not any(f[2] in ("datetime", "timespan") for f in facts):
            continue
        p = mod._find(project)
        prim, books = read_origin_project_all(p)
        books = [b for b in drop_empty_library_books(books) if not b.metadata.get("is2D")]
        conv = od.convert_project(p.read_bytes(), ".opj", prim, books, []).books
        for sheet, column, kind, row, expected in facts:
            if kind not in ("datetime", "timespan"):
                continue
            col = chr(ord("A") + column)
            got = od._located(conv[sheet], col)
            assert got is not None
            if kind == "datetime":
                when = dt.datetime.fromtimestamp(round(got[row]), dt.UTC)
                assert when == dt.datetime(*expected, tzinfo=dt.UTC), (project, col, row)
            else:
                assert round(got[row]) == expected, (project, col, row)
            checked += 1
    assert checked >= 5


@real
@pytest.mark.skipif(
    not has_project(_CORPUS / f"{_TEST_FILES}/WksDifferentDiagramAssoc.opj"), reason="no file"
)
def test_the_import_and_the_lazy_book_route_decide_the_same(tmp_path: Path) -> None:
    src = _CORPUS / f"{_TEST_FILES}/WksDifferentDiagramAssoc.opj"
    p = tmp_path / "dates.opj"
    shutil.copy(src, p)
    imp = client.post("/api/parsers/import", json={"path": str(p)}).json()
    stub = next(b for b in imp["books"] if b["id"] == "Dates")
    assert stub["metadata"]["origin_dates"]["converted"] and stub["metadata"]["time_is_datetime"]
    assert imp["metadata"]["origin_dates"] == {"converted": [], "kept": {}}  # the primary has none
    got = client.post("/api/parsers/books/data", json={"book_id": "Dates", "path": str(p)}).json()
    assert got["time"] == stub["preview"]["time"]  # the preview and the full book agree
    old = client.post(
        "/api/parsers/books/data", json={"book_id": "Dates", "path": str(p), "raw_dates": True}
    ).json()
    assert "origin_dates" not in old["metadata"] and "time_is_datetime" not in old["metadata"]
    assert old["time"][0] == pytest.approx(got["time"][0] / 86400 + 2440587.0)
    assert len(_bookcache._cache) == 2  # the two reads are two entries


@real
@pytest.mark.skipif(
    not has_project(_CORPUS / "generated/line/dates/specimen.opju"), reason="no specimen"
)
def test_no_converted_cell_of_the_corpus_is_wrong() -> None:
    """Every converted cell equals an independent datetime computation."""
    wrong = converted = 0
    for p in sorted(_CORPUS.rglob("*.opj*")):
        if p.suffix.lower() not in (".opj", ".opju") or "synthetic" in str(p):
            continue
        try:
            raw = p.read_bytes()
            prim, books = read_origin_project_all(p, raw=raw)
        except Exception:  # noqa: BLE001
            continue
        books = drop_empty_library_books(books)
        every = books if any(od._book_id(b) == od._book_id(prim) for b in books) else [prim, *books]
        if not od._candidates(raw, p.suffix.lower(), every):
            continue
        figs, _ = origin_figures_and_fidelity(raw, p.suffix.lower(), books, primary=prim)
        c = od.convert_project(raw, p.suffix.lower(), prim, books, figs)
        for old, new in zip(books, c.books, strict=True):
            for col in new.metadata[od.RULE_KEY]["converted"]:
                a, b = od._located(old, col), od._located(new, col)
                assert a is not None and b is not None
                for x, y in zip(a[np.isfinite(a)], b[np.isfinite(b)], strict=True):
                    if new.metadata["origin_column_formats"][col]["kind"] == "time":
                        want = float(x) * 86400
                    else:
                        want = (
                            (dt.datetime(1970, 1, 1) + dt.timedelta(days=float(x) - 2440587.0))
                            - dt.datetime(1970, 1, 1)
                        ).total_seconds()
                    wrong += abs(want - y) > 2e-3
                    converted += 1
    assert converted > 0 and wrong == 0


def test_a_converted_date_x_is_marked_so_its_ticks_start_at_the_axis_start() -> None:
    """Origin starts date ticks at the axis start (heatbudget): the figure says its X is a date."""
    from quantized.io.origin_dates_figures import convert_figure

    curve = {"book": "B", "x": "A", "y": "C"}
    fig = {"x_from": 2459730.5, "x_to": 2459830.5, "x_step": 10.0, "curves": [curve]}
    out = convert_figure(fig, {("B", "A"): "datetime"})
    assert out["x_is_date"] is True
    assert out["x_from"] == (2459730.5 - 2440587) * 86400 and out["x_step"] == 864000.0
    assert "x_is_date" not in convert_figure(fig, {})  # nothing converted: nothing marked


@pytest.mark.parametrize("state", ["split", "linked scale", "unread"])
def test_a_second_y_axis_does_not_stop_a_date_column_converting(state: str) -> None:
    """F-1600: the date X converts, with the Y date column on either scale."""
    second = {"from": 0.0, "to": 9.0, "step": 1.0, "log": False}
    fig = _fig(curves=[
        {"book": "B1", "x": "A", "y": "B"}, {"book": "B1", "x": "A", "y": "B", "secondY": True},
    ])  # fmt: skip
    plain = _run(_book(), [_fig()])
    if state == "split":
        fig["curves"][1]["y"] = "C"  # the second scale is the date axis
        second = {"from": DAY0, "to": DAY0 + 3, "step": 1.0, "log": False}
        figs = split_second_axis([{**fig, "second_y": second, "frame": FRAME}])
        assert len(figs) == 2
    else:
        figs = [{**fig, **({"second_y_unread": True} if state == "unread" else {})}]
    done = _run(_book(), figs)
    assert done.books[0].time[0] == plain.books[0].time[0] == 1767225600.0
    assert done.figures[0]["x_from"] == plain.figures[0]["x_from"]
    if state == "split":
        assert done.figures[0]["y_to"] == 4.0
        assert done.figures[1]["y_from"] == 1767225600.0  # the date scale, in seconds

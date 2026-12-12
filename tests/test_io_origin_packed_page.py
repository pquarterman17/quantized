"""A fit page's own axis titles, legend flag and plot count come from the unpacked page (F-940).

Synthetic shape: an LZ4 attachment holding a ``FitLine`` page (its layer anchor, the ``XB`` / ``YL``
/ ``YR`` title objects and a ``Legend``) and a ``Residual`` page, in a file whose raw bytes hold
none of the text. ``realdata`` anchors: the fit pages of Meyer / tilapia, whose titles Origin 2026b
reads back as ``%(?X)`` / ``%(?Y)`` (``fitline_oracle.py``, 2026-12-11).
"""

from __future__ import annotations

from pathlib import Path

import pytest

from opju_text_builder import text_object
from quantized.io.origin_project.opju_packed_page import layer_title_fields, packed_page_window
from quantized.io.origin_project.opju_unresolved_columns import extract_curves_noting_unresolved
from quantized.routes.parsers import _import_with_books
from test_io_origin_packed_layer import _PAGES, _TABLE, _file, _page, _token

_ANCHOR = b"\x03\x00\x00\x1f" + b"\x00" * 8
_LEGEND = "\\l(1) %(1,@LG)\r\n\\l(2) %(2,@LG)"


def _fit_page(*, yl_hidden: bool = False) -> list[bytes]:
    return [
        _page(b"FitLine1", 0x8E),
        _ANCHOR,
        text_object("YR", "%(?Y)", hidden=True),
        text_object("XB", "%(?X)"),
        text_object("YL", "%(?Y)", hidden=yl_hidden),
        text_object("Legend", _LEGEND),
        _page(b"Residual1", 0x8D),
        _ANCHOR,
        text_object("XB", "residual x"),
        text_object("YL", "residual y"),
    ]


def test_the_titles_of_the_named_page_are_read_from_the_unpacked_page() -> None:
    b, start = _file(_fit_page())
    out = layer_title_fields(b, start, len(b), None, "FitLine1", False)
    assert (out["x_title"], out["y_title"], out["y2_title"]) == ("%(?X)", "%(?Y)", "")
    assert out["y2_title_hidden"] is True
    assert out["n_curves"] == 2  # the page lists two plots: auto titles wait for both
    assert "show_legend" not in out  # a shown legend: no statement


def test_the_residual_page_is_not_the_fit_pages() -> None:
    b, start = _file(_fit_page())
    out = layer_title_fields(b, start, len(b), None, "Residual1", False)
    assert (out["x_title"], out["y_title"]) == ("residual x", "residual y")


def test_a_hidden_axis_title_is_read() -> None:
    b, start = _file(_fit_page(yl_hidden=True))
    out = layer_title_fields(b, start, len(b), None, "FitLine1", False)
    assert out["y_title"] == "" and out["y_title_hidden"] is True


def test_a_page_the_attachment_does_not_name_reads_as_before() -> None:
    """NEG: an unnamed or unknown page, or an anchor outside every attachment, takes the old
    reader (compressed bytes: no title), never a guess from the first page."""
    b, start = _file(_fit_page())
    assert packed_page_window(b, start, "") is None
    assert packed_page_window(b, start, "Other") is None
    assert packed_page_window(b, 3, "FitLine1") is None
    out = layer_title_fields(b, start, len(b), None, "Other", False)
    assert out["x_title"] == "" and "n_curves" not in out


def test_a_page_with_two_layer_anchors_binds_nothing() -> None:
    """NEG: which anchor is the figure's cannot be told, so the page is not read."""
    parts = _fit_page()
    parts.insert(2, _ANCHOR)
    b, start = _file(parts)
    assert packed_page_window(b, start, "FitLine1") is None


def test_curves_the_raw_search_drew_from_half_copied_bytes_are_replaced_by_the_pages() -> None:
    """The raw search met one token of the page by luck (a literal run) and drew only the data
    column: the page's own tokens (data and fit curve) replace it, with the page's own notes."""
    b, start = _file(_PAGES)
    b += _token(7)  # a token the raw search finds: the data column alone
    omitted: list[tuple[int, dict[str, str]]] = []
    got = extract_curves_noting_unresolved(
        b, start, len(b), _TABLE, None, omitted, None, None, page="FitLine1"
    )
    assert [c["y"] for c in got] == ["C", "B"]
    plain = extract_curves_noting_unresolved(
        b, start, len(b), _TABLE, None, [], None, None, page="Other"
    )
    assert [c["y"] for c in plain] == ["C"]  # NEG: a page the attachment does not name: as before


# ---- realdata anchors (Origin 2026b read-back: xb = %(?X), yl = %(?Y), 2026-12-11) ----

_MINIS = "origin/public/MeyerJackson_Minis-JGP-2024/Figure 3 and 4 amplitude - rise time data.opju"
_FIT = "origin/public/shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生长指标非线性拟合.opju"
_UV = (
    "origin/public/everton-grs_IEEE-Dosimetry-Strategies-for-Non-Autonomous-UV-C-Robots/"
    "ManuscriptImages/figure5.opju"
)


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("rel", "page", "x", "y"),
    [
        (_MINIS, "FitLine64", "Mean rise-time (msec)", "Slope (msec/pA)"),
        (_MINIS, "FitLine63", "Mean rise-time (msec)", "Slope (msec/pA)"),
        (_FIT, "FitLine1", "A", "C"),
        (_FIT, "FitLine5", "A", "D"),
    ],
)
def test_realdata_a_fit_page_names_its_axes_like_origin(
    corpus_dir: Path, rel: str, page: str, x: str, y: str
) -> None:
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    payload, _books = _import_with_books(p)
    fig = next(f for f in payload["figures"] if f["name"] == page)
    assert (fig["x_title"], fig["y_title"]) == (x, y)


_BIALEK = (
    "origin/public/otyliab_acedemic-projects/Analiza-Spektroskopowa/"
    "Analiza-Spektroskopowa-Bialek.opju"
)
# page -> the (book, x, y) of every plot Origin lists on it (2026-12-11, fitline_oracle.py)
_PLOTS = {
    (_UV, "FitLine"): [("Book1", "A", "B"), ("Book1@3", "A", "B")],
    (_UV, "FitLine1"): [("Book1", "A", "B"), ("Book1@5", "A", "B")],
    (_MINIS, "FitLine64"): [("Book31", "H", "B"), ("Book31@15", "A", "B")],
}


@pytest.mark.realdata
@pytest.mark.parametrize(("rel", "page"), list(_PLOTS))
def test_realdata_a_fit_page_draws_every_plot_origin_lists(
    corpus_dir: Path, rel: str, page: str
) -> None:
    """The raw search drew the data alone on figure5 and a wrong fit column on Meyer
    ``FitLine64`` (``C`` / ``D`` of the fit sheet, Origin plots ``A`` / ``B``)."""
    p = corpus_dir / rel
    if not p.is_file():
        pytest.skip(f"{rel} not present")
    payload, _books = _import_with_books(p)
    fig = next(f for f in payload["figures"] if f["name"] == page)
    assert [(c["book"], c["x"], c["y"]) for c in fig["curves"]] == _PLOTS[(rel, page)]
    assert fig["curves"][-1]["style"] == "line" and fig["curves"][-1]["color"] == "#FF0000"
    assert not fig.get("curve_sheet_omitted")


@pytest.mark.realdata
def test_realdata_a_fit_page_of_fourteen_plots_draws_all_fourteen(corpus_dir: Path) -> None:
    p = corpus_dir / _BIALEK
    if not p.is_file():
        pytest.skip("Bialek not present")
    payload, _books = _import_with_books(p)
    fig = next(f for f in payload["figures"] if f["name"] == "FitLine")
    assert len(fig["curves"]) == fig["n_curves"] == 14  # data, 12 peaks, their sum
    assert fig["curves"][0]["color"] == "#000000" and fig["curves"][-1]["color"] == "#FF0000"
    assert (fig["x_title"], fig["y_title"]) == ("A", "B")


# ---- the plots' look from the unpacked record (F-940; F-811 judged it against the wrong plot) ----


@pytest.mark.realdata
def test_realdata_every_fit_page_plot_look_equals_the_read_back() -> None:
    """Colour, plot type, dash, symbol, size and width of every FitLine plot the import draws
    equal Origin's read-back (the curve-style oracle, local only): F-811 had them withheld because
    its comparison paired a fit page's data plot with the fit curve of the same column letter on
    another sheet. A shape Origin draws that the import has no name for (sphere, kind 20) stays
    absent, never another shape."""
    import json
    import os
    import sys

    from origin_corpus import origin_corpus_dir

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    import curve_style_compare as ccmp

    folder = os.environ.get("QZ_ORIGIN_SPECIMENS_W35")
    base = Path(folder) if folder else Path.home() / "origin_specimens_w35"
    path = base / "curve_style_oracle" / "curve_style.json"
    corpus = origin_corpus_dir()
    if corpus is None or not path.is_file():
        pytest.skip("curve_style oracle or Origin corpus absent")
    data = json.loads(path.read_text(encoding="utf-8"))
    equal = 0
    different: list[str] = []
    for rel, row in data.items():
        if rel == "_meta" or row.get("status") != "ok" or not (corpus / rel).is_file():
            continue
        pages = [p for p in row["pages"] if p["name"].startswith("FitLine")]
        if not pages or not rel.endswith(".opju"):
            continue
        counts, _cases, _skips = ccmp.compare_file(
            {**row, "pages": pages}, ccmp.decode_file(corpus / rel)
        )
        for field in ("plot_type", "color", "dash", "symbol", "symbol_size", "line_width"):
            equal += counts[(field, "equal")]
            if counts[(field, "different")]:
                different.append(f"{rel}: {field} x{counts[(field, 'different')]}")
    assert not different, different
    assert equal >= 60, equal

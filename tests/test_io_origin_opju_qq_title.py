"""The normal Q-Q page's plot title (F-200): ``Normal Q-Q Plot of %(1X)`` expanded to the column.

Pass 27 (C2): the imported page opened without "Normal Q-Q Plot of B". The title frame of the
Origin 2026b page carries flag byte ``26`` (the Pareto's carries ``06``); ``%(1X)`` is plot 1's X
column, the derived sheet's sorted sample, whose long name is the source column's name. Mapped
only when that long name proves it. The synthetic cases pin the rule and its refusals (the frame
reader is monkeypatched: building a ``.opju`` is out of scope); the ``realdata`` anchors read the
``qq`` specimen in place.
"""

from __future__ import annotations

from typing import Any

import pytest

from quantized.io.origin_project import opju_qq
from quantized.io.origin_project.opju_page_titles import page_span, page_title_texts
from quantized.io.origin_project.opju_qq import apply_qq
from test_io_origin_opju_qq import _books, _page
from test_io_origin_opju_stat_plots import _figures, _specimen

TITLE = "Normal Q-Q Plot of %(1X)"


def _fold(
    monkeypatch: pytest.MonkeyPatch, text: str, long_name: str | None = "B"
) -> dict[str, Any]:
    monkeypatch.setattr(opju_qq, "page_span", lambda b, name: (0, 1))
    monkeypatch.setattr(
        opju_qq, "page_title_texts", lambda b, span: {"plot_title": text} if text else {}
    )
    books = _books()
    if long_name is not None:
        books[1].metadata["x_column_long"] = long_name
    (fig,) = apply_qq(_page(), books, b"raw")
    return fig


def test_the_title_template_expands_to_the_source_columns_name(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert _fold(monkeypatch, TITLE)["plot_title"] == "Normal Q-Q Plot of B"


@pytest.mark.parametrize(
    ("text", "long_name"),
    [
        ("", "B"),  # the file has no title frame
        ("Normal Q-Q Plot of B", "B"),  # no template: nothing to expand (a literal is not mapped)
        ("%(1X) vs %(1X)", "B"),  # two tokens
        (TITLE, "Other"),  # the X long name is not the source column
        (TITLE, ""),  # no long name
        (TITLE, None),  # the sheet records none
    ],
)
def test_an_unproven_title_is_not_mapped(
    monkeypatch: pytest.MonkeyPatch, text: str, long_name: str | None
) -> None:
    fig = _fold(monkeypatch, text, long_name)
    assert "plot_title" not in fig and fig["curves"][0]["plotType"] == "qq"  # the page still folds


def test_no_raw_bytes_means_no_title() -> None:
    (fig,) = apply_qq(_page(), _books())
    assert "plot_title" not in fig


@pytest.mark.realdata
def test_realdata_the_specimen_title_frame_reads_and_the_page_opens_titled() -> None:
    path = _specimen("qq")
    raw = path.read_bytes()
    span = page_span(raw, "Graph1")
    assert span is not None
    assert page_title_texts(raw, span)["plot_title"] == TITLE  # flag byte 0x26 (was unread)
    (fig,) = [f for f in _figures(path) if f.get("name") == "Graph1"]
    assert fig["plot_title"] == "Normal Q-Q Plot of B"  # the picture's own title (specimen.png)
    assert fig["curves"][0]["plotType"] == "qq"


@pytest.mark.realdata
@pytest.mark.parametrize(
    "name", ["cdf", "marginal", "paired", "pareto", "ridgeline", "half_violin"]
)
def test_realdata_the_wider_frame_reader_changes_no_other_specimens_title(name: str) -> None:
    """Every other specimen's title is the one the frame with flag ``06`` already gave."""
    raw = _specimen(name).read_bytes()
    from quantized.io.origin_project.opju_figure_curves import opju_pages

    for _, page in opju_pages(raw):
        span = page_span(raw, page)
        title = page_title_texts(raw, span).get("plot_title", "") if span else ""
        assert "Q-Q" not in title
        if name == "pareto" and page == "Graph1":
            assert title == "%(1X,@LA)"

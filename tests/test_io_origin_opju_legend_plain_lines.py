"""A legend with lines that name no plot still reads its captions (F-1611)."""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_legend_plain_lines import split_plain_lines
from quantized.io.origin_project.opju_text_frames import _legend_labels, _plain


def _split(*lines: str) -> tuple[list[str], str]:
    return split_plain_lines(list(lines), _plain)


def test_a_condition_under_the_entries_becomes_the_title_and_the_captions_are_read() -> None:
    lines = [r"\l(1) \g(D)u = 3%", r"\l(2) \g(D)u = 6%", "P = 1 kN"]
    assert _legend_labels(lines) == []  # the reader alone refuses the whole legend
    entries, title = _split(*lines)
    assert _legend_labels(entries) == ["Δu = 3%", "Δu = 6%"] and title == "P = 1 kN"


def test_a_heading_above_the_entries_is_the_title() -> None:
    entries, title = _split("  Doppler Shift", r"\l(1)10 Hz", r"\l(2)100 Hz")
    assert title == "Doppler Shift" and _legend_labels(entries) == ["10 Hz", "100 Hz"]


def test_an_indented_line_continues_the_caption_above_it() -> None:
    entries, title = _split(r"\l(1) Transformed perceived", "         risk ratings ")
    assert title == "" and _legend_labels(entries) == ["Transformed perceived risk ratings"]


@pytest.mark.parametrize(
    "lines",
    [
        [r"\l(1) a", "between", r"\l(2) b"],
        [r"\l(1) a", "%(?Y)"],
        [r"\l(1) a", "Sample %(1)"],  # Origin prints the name of curve 1 there
        ["%(1) and %(2)", r"\l(1) a", r"\l(2) b"],
        [r"\l(1) a", "     $(x)"],
        [r"text \l(1) a", "below"],
        ["no entry at all"],
    ],
)
def test_what_cannot_be_split_is_left_as_it_was(lines: list[str]) -> None:
    assert _split(*lines) == (lines, "")


@pytest.mark.realdata
def test_realdata_the_load_case_legend_reads_its_typed_captions() -> None:
    folder = origin_corpus_dir() / "public" / "MehsamKhan_Analytical-model---STS"
    path = folder / "model implementation 1 kN.opju"
    if not has_project(path):
        pytest.skip("corpus absent")
    figs = figures_opju.extract_figures_opju(path.read_bytes())
    fig = next(f for f in figs if f["name"] == "G-13g")
    assert fig["legend_labels"] == ["Δu = 3%", "Δu = 6%", "Δu = 9%"]
    assert fig["legend_title"] == "P = 1 kN"

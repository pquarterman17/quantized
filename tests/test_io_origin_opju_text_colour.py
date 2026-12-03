"""The inline colour of an Origin note (``opju_text_colour``, F-534): a colour code in its text."""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_text_colour import inline_colour
from quantized.io.origin_project.opju_text_records import text_look, text_records

B = chr(92)


def rich(text: str) -> str:
    """``~`` stands for the backslash of Origin's markup."""
    return text.replace("~", B)


@pytest.mark.parametrize(
    ("text", "colour"),
    [
        ("~c2(SOP = 110.1 W)", "#FF0000"),  # 1-based: 2 is red
        ("~c1(30 A )~f:m(~c1(+))~c1( 0.1 A)", "#000000"),  # black over a red record, fonts between
        ("~c18881695(Max = 447)\r\n~c18881695(Mean = 59)", "#9F1C20"),  # 0x01BBGGRR
        ("~b(~c18128808(CWO+)~c33518175(~c18128808(BiOBr)~-(~c18128808(0.5))))", "#A89F14"),
        ("~c4(J)~-(~c4(SC)) ~c4(=25.0 (mA))", "#0000FF"),  # plain brackets inside
    ],
)
def test_one_colour_on_every_character_is_read(text: str, colour: str) -> None:
    assert inline_colour(rich(text)) == colour


@pytest.mark.parametrize(
    "text",
    [
        None,
        "",
        "Max = 447",
        "J = 25.8 ~c2(J = 25.9)",  # a part without a colour
        "~c2(a)~c3(b)",  # two colours
        "~c(a)",  # no number
        "~c2 a",
        "~c999(a)",  # no palette entry
        "~c2(" * 200,
    ],
)
def test_anything_else_keeps_the_records_colour(text: str | None) -> None:
    assert inline_colour(None if text is None else rich(text)) is None


PROJECT = origin_corpus_dir() / "public/mobilebandwidth_Artifacts/plots/Figure_11.opju"


@pytest.mark.realdata
@pytest.mark.skipif(not has_project(PROJECT), reason="local-only Origin corpus not present")
def test_a_note_is_drawn_in_the_colour_its_text_names() -> None:
    raw = PROJECT.read_bytes()
    notes = [r for r in text_records(raw, 0, len(raw)) if "Median" in str(r.text)]
    coded = [r for r in notes if inline_colour(r.text)]
    assert len(notes) == 3 and len(coded) == 1  # one note in markup, two by their record
    assert text_look(coded[0])["color"] == inline_colour(coded[0].text) != "#FF8000"
    assert len({text_look(r)["color"] for r in notes}) == 3

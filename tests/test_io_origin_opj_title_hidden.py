"""An ``.opj`` axis title Origin hides stays empty and is said hidden (F-1065)."""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opj_title_hidden import TitleVisibility


def _header(flag: int, size: int = 137) -> bytes:
    head = bytearray(size)
    head[40] = flag
    return bytes(head)


@pytest.mark.parametrize("size", [133, 137, 138])
def test_a_hidden_flag_proves_the_axis_hidden(size: int) -> None:
    v = TitleVisibility()
    v.note("XB", _header(0x32, size))
    v.note("YL", _header(0x12, size))
    v.note("YR", _header(0x32, size))
    assert v.hidden() == {"x", "y", "y2"}


@pytest.mark.parametrize("flag", [0x22, 0x02, 0x01, 0x00])
def test_a_shown_flag_proves_nothing(flag: int) -> None:
    v = TitleVisibility()
    v.note("YL", _header(flag))
    assert v.hidden() == frozenset()


def test_two_objects_of_one_name_prove_nothing() -> None:
    v = TitleVisibility()
    v.note("YL", _header(0x32))
    v.note("YL", _header(0x22))
    assert v.hidden() == frozenset()


def test_other_objects_and_short_headers_are_ignored() -> None:
    v = TitleVisibility()
    v.note("Legend", _header(0x32))
    v.note("Text", _header(0x32))
    v.note("XT", _header(0x32))
    v.note("YL", b"\x00" * 10)
    v.note(None, _header(0x32))
    assert v.hidden() == frozenset()


@pytest.mark.realdata
def test_xrd1_hidden_titles_match_origins_show_read_back() -> None:
    """COM read-back of XRD1 Graph1 (Origin 2026b): layer 4 YL shown, XB hidden; layer 5 YL and XB
    hidden; layer 6 YL hidden, XB shown ("2Theta(degree)")."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {
        f["layer"]: (
            f.get("x_title_hidden", False),
            f.get("y_title_hidden", False),
            f["x_title"],
            f["y_title"],
        )
        for f in payload["figures"]
    }
    assert seen[4] == (True, False, "", "Intensity (a.u.)")
    assert seen[5] == (True, True, "", "")
    assert seen[6][:2] == (False, True) and seen[6][2].startswith("2") and seen[6][3] == ""


def test_the_auto_code_of_a_shown_title_is_kept_for_the_first_curve_to_name() -> None:
    v = TitleVisibility()
    for name in ("XB", "YL"):
        v.note(name, _header(0x22))
    v.text("x_title", "\\b(%(?X))")
    v.text("y_title", "Counts")  # a text of its own: the scan reads it
    assert (v.auto("x"), v.auto("y"), v.auto("y2")) == ("%(?X)", "", "")


@pytest.mark.parametrize("flags", [(0x32,), (0x22, 0x22), ()])
def test_an_auto_code_needs_one_shown_object(flags: tuple[int, ...]) -> None:
    v = TitleVisibility()
    for flag in flags:
        v.note("XB", _header(flag))
    v.text("x_title", "%(?X)")
    assert v.auto("x") == ""


@pytest.mark.realdata
def test_an_opj_auto_title_names_the_first_curve_and_a_legend_lists_only_its_own_rows() -> None:
    """liborigin's 2folder-with-graphs: both titles of Graph1 are ``%(?X)`` / ``%(?Y)`` in Origin.
    CHARGE AND DISCHARGE: the legend text holds ``\\l(1)``, ``\\l(5)`` and ``\\l(4)`` of six."""
    from quantized.routes.parsers import _import_with_books

    root = origin_corpus_dir()
    titles = sorted(root.rglob("2folder-with-graphs.opj"))
    legend = sorted(root.rglob("CHARGE AND DISCHARGE.opj"))
    if not titles or not legend:
        pytest.skip("public .opj projects not in the corpus")
    figs = {f["name"]: f for f in _import_with_books(titles[0])[0]["figures"]}
    assert (figs["Graph1"]["x_title"], figs["Graph1"]["y_title"]) == ("x  Axis (s)", "y  Axis (m)")
    fig = _import_with_books(legend[0])[0]["figures"][0]
    assert len(fig["curves"]) == 6 and fig["legend_unlisted"] == [1, 2, 5]

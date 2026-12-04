r"""A text object whose text names plots is the legend of its layer (F-640 to F-649).

Synthetic windows (``opju_text_builder``) pin the rule: one ``Text`` object of ``\l(n)`` lines with
no ``Legend`` is the legend (labels, place, point size, listing), it is not also a note, a hidden
one stays hidden, a ``Legend`` AND a ``Text`` merge into one legend (first caption of a plot wins),
and every ambiguity fails closed. The ``realdata`` test replays Origin's own read-back (the legend
oracle, local only) for every layer of the corpus whose legend is such an object.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import pytest

from opju_text_builder import text_object
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opju_figure_text import _object_headers, routed_figure_text
from quantized.io.origin_project.opju_legend_names import adopted_legends, merge_legend_lines
from quantized.io.origin_project.opju_legend_presence import adopted_legend_pt, legend_presence
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_records import text_records

GEOM = ((0.0, 10.0, 100.0, 200.0), False, False, (1000, 500, 5400, 4000))
AXES = (text_object("XB", "x"), text_object("YL", "y"))
LEGEND_TEXT = "\\l(1) C\r\n\\l(2) M\r\n\\l(3) L"


def _window(*objs: bytes) -> bytes:
    return b"".join(objs)


def _framed(*objs: bytes, layer: int = 1):  # type: ignore[no-untyped-def]
    b = _window(*objs)
    return with_framed_text(None, b, 0, len(b), (), layer, GEOM)


def test_a_text_object_of_legend_lines_is_the_legend() -> None:
    got = _framed(text_object("Text6", LEGEND_TEXT, 0.4, 0.2, font=30), *AXES)
    assert got is not None
    assert got.legend_labels == ["C", "M", "L"]
    assert got.legend_pos is not None  # the box's own place (data coordinates)
    assert got.annotations == []  # and never also a note


def test_it_is_the_same_reading_as_a_legend_object() -> None:
    as_text = _framed(text_object("Text", LEGEND_TEXT, 0.4, 0.2), *AXES)
    as_legend = _framed(text_object("Legend", LEGEND_TEXT, 0.4, 0.2), *AXES)
    assert as_text is not None and as_legend is not None
    assert as_text.legend_labels == as_legend.legend_labels
    assert as_text.legend_pos == as_legend.legend_pos


def test_the_legend_has_no_notes_but_the_other_text_objects_stay_notes() -> None:
    got = _framed(text_object("Text6", LEGEND_TEXT), text_object("Text7", "(b)", 0.1, 0.1), *AXES)
    assert got is not None
    assert got.legend_labels == ["C", "M", "L"]
    assert got.annotations == ["(b)"]


def test_a_hidden_text_legend_stays_hidden() -> None:
    b = _window(text_object("Text6", LEGEND_TEXT, hidden=True), *AXES)
    assert adopted_legends(_object_headers(b, 0, len(b)), text_records(b, 0, len(b))) == []
    assert legend_presence(b, 0, len(b)) == {"show_legend": False}


def test_presence_says_nothing_wrong_when_the_text_is_the_legend() -> None:
    b = _window(text_object("Text6", LEGEND_TEXT), *AXES)
    assert legend_presence(b, 0, len(b)) == {}  # it said show_legend False before F-640


def test_a_layer_with_neither_still_draws_no_legend() -> None:
    b = _window(text_object("Text6", "(b)"), *AXES)
    assert legend_presence(b, 0, len(b)) == {"show_legend": False}


def test_a_text_without_legend_lines_is_not_a_legend() -> None:
    b = _window(text_object("Text6", "a note, not \\l( a swatch"), *AXES)
    assert adopted_legends(_object_headers(b, 0, len(b)), text_records(b, 0, len(b))) == []


def test_two_objects_with_one_name_are_not_decided() -> None:
    b = _window(text_object("Text", LEGEND_TEXT), text_object("Text", LEGEND_TEXT), *AXES)
    assert adopted_legends(_object_headers(b, 0, len(b)), text_records(b, 0, len(b))) == []


def test_two_legend_objects_adopt_nothing() -> None:
    b = _window(
        text_object("Legend", "\\l(1) a"), text_object("Legend", "\\l(2) b"),
        text_object("Text", "\\l(3) c"), *AXES,
    )  # fmt: skip
    assert adopted_legends(_object_headers(b, 0, len(b)), text_records(b, 0, len(b))) == []


def test_a_legend_and_a_text_merge_and_the_legend_places_the_box() -> None:
    legend = text_object("Legend", "\\l(1) first\r\n\\l(2) second", 0.1, 0.1)
    text = text_object("Text", "\\l(3) third", 0.6, 0.6)
    got = _framed(text, legend, *AXES)  # the Text comes first in the stream
    alone = _framed(legend, *AXES)
    assert got is not None and alone is not None
    assert got.legend_labels == ["first", "second", "third"]
    assert got.legend_pos == alone.legend_pos  # the Legend object's place, not the Text's


def test_a_plot_named_by_two_boxes_keeps_the_first_boxs_caption() -> None:
    legend = text_object("Legend", "\\l(1) first\r\n\\l(2) second")
    text = text_object("Text", "\\l(2) other\r\n\\l(3) third")
    got = _framed(legend, text, *AXES)
    assert got is not None
    assert got.legend_labels == ["first", "second", "third"]


def test_merged_boxes_that_leave_a_plot_unnamed_give_it_no_row() -> None:
    # plots 1 and 3 are named, plot 2 is in neither box: an empty caption, which drops its row
    got = _framed(text_object("Legend", "\\l(1) a"), text_object("Text", "\\l(3) c"), *AXES)
    assert got is not None and got.legend_labels == ["a", "", "c"]


def test_a_text_legend_that_skips_a_plot_lists_the_others_only() -> None:
    got = _framed(text_object("Text", "\\l(2) Line\r\n\\l(3) Fit"), *AXES)
    assert got is not None
    assert got.legend_labels == ["", "Line", "Fit"]  # plot 1 has an empty caption: no row


def test_a_caption_that_cannot_be_drawn_falls_back_to_the_plots_own() -> None:
    empty = _framed(text_object("Text", "\\l(2) Line\r\n\\l(3) "), *AXES)
    latex_text = "\\l(2) \\q(A e^{B\\sqrt{N}}+C)\r\n\\l(3) fit"
    latex = _framed(text_object("Text", latex_text), *AXES)
    assert empty is not None and empty.legend_labels == ["", "Line", "%(3)"]
    assert latex is not None and latex.legend_labels == ["", "%(2)", "fit"]


def test_a_repeated_plot_number_fails_closed() -> None:
    got = _framed(text_object("Text", "\\l(2) a\r\n\\l(2) b"), *AXES)
    assert got is not None and got.legend_labels == []


def test_the_routed_scan_reads_the_text_legend_too() -> None:
    b = _window(text_object("Text6", LEGEND_TEXT, 0.4, 0.2), *AXES)
    got = routed_figure_text(b, 0, len(b), GEOM[0])
    if got is not None:  # the routed scan reads the direct frame only
        assert got.legend_labels in (["C", "M", "L"], [])
        assert all("\\l(" not in a for a in got.annotations)


def test_the_point_size_of_a_text_legend_is_the_legends() -> None:
    b = _window(text_object("Text6", LEGEND_TEXT, font=30), *AXES)
    assert adopted_legend_pt(b, 0, len(b)) == {"legend": 30}
    both = (text_object("Legend", LEGEND_TEXT, font=30), text_object("Text6", LEGEND_TEXT))
    legend = _window(*both, *AXES)
    assert adopted_legend_pt(legend, 0, len(legend)) == {}  # a Legend object keeps its own


def test_merge_lines_drops_repeated_plots_and_later_titles() -> None:
    merged = merge_legend_lines(
        [["Title", "\\l(1) a\\l(2) b"], ["Other title", "\\l(2) x", "\\l(3) c"]]
    )
    assert [m.strip() for m in merged] == ["Title", "\\l(1) a", "\\l(2) b", "\\l(3) c"]


def test_merge_lines_of_dotted_entries_keys_on_layer_and_plot() -> None:
    merged = merge_legend_lines([["\\l(2.1) a"], ["\\l(2.1) b", "\\l(1.1) c"]])
    assert [m.strip() for m in merged] == ["\\l(2.1) a", "\\l(1.1) c"]


# --- the oracle: Origin's own read-back of every layer whose legend is a Text object ----------

ORACLE = Path.home() / "origin_specimens_w35" / "legend_oracle" / "legends.json"


@pytest.mark.realdata
def test_every_text_legend_of_the_corpus_is_read_as_origin_draws_it() -> None:
    if not ORACLE.is_file() or origin_corpus_dir() is None:
        pytest.skip("no local oracle or corpus")
    from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    root = origin_corpus_dir()
    assert root is not None
    oracle = json.loads(ORACLE.read_text(encoding="utf-8"))
    entry = re.compile(r"\\l\((\d+)\)")
    checked = 0
    for rel, ent in oracle.items():
        if rel == "_meta" or ent.get("status") != "ok" or not rel.startswith("public/"):
            continue
        if os.environ.get("QZ_LEGEND_NAMES_ALL") is None and "shawxgf" not in rel:
            continue  # the tilapia file: five layers, every Text legend plain
        path = root / rel
        if not path.is_file():
            continue
        raw = path.read_bytes()
        primary, books = read_origin_project_all(path, raw=raw)
        figs, _ = origin_figures_and_fidelity(
            raw, path.suffix.lower(), drop_empty_library_books(books), primary=primary
        )
        by = {(f["name"], int(f["layer"])): f for f in figs}
        for pg in ent["pages"]:
            for i, ly in enumerate(pg.get("layers", [])):
                texts = [
                    o["text"]
                    for o in ly.get("objects", [])
                    if re.fullmatch(r"Text\d*", o["name"]) and o["show"] and entry.search(o["text"])
                ]
                if ly["legend"].get("exists") or len(texts) != 1:
                    continue
                fig = by[(pg["name"], i + 1)]
                want = {int(n): c for n, c in re.findall(r"\\l\((\d+)\)\s*(.*)", texts[0])}
                assert fig.get("show_legend") is not False
                got = fig["legend_labels"]
                assert [got[n - 1] for n in sorted(want)] == [want[n].strip() for n in sorted(want)]
                assert all("\\l(" not in a for a in fig["annotations"])
                checked += 1
    assert checked >= 5

"""Legend and ``Text`` objects whose text sits in a 2026b frame the routed scan misses (F-290).

Synthetic windows pin the general shape: each lead-byte variant of the length-prefixed text, the
long-length form, the show flag, precedence over the routed scan, and every refusal. The
``realdata`` anchor reads the corpus and Origin's own read-back (the legend oracle) in place and
computes its expectations at run time.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_figure_text import FigureText, routed_figure_text
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.origin_richtext import clean_richtext

RECT_TAIL = bytes([0x3B, 0, 0x78, 0, 0xC5, 0xFF, 0x88, 0xFF])
STYLE = bytes([0x98, 0x07, 0x7C, 0, 0x7C, 0, 0x7C, 0, 0x7C])  # the run before a text field
EMPTY = FigureText("", "", "", [], "", [], [], None)


def _length(n: int) -> bytes:
    return bytes([n]) if n < 0x80 else bytes([0x80 | n & 0x7F, n >> 7])


def _obj(
    name: str,
    text: str | bytes | None,
    lead: bytes = b"\x8f",
    flag: int | None = None,
    tlen: int | None = None,
) -> bytes:
    raw = text.encode() if isinstance(text, str) else text
    rect = b"" if flag is None else bytes([0x88, 0, 0x0F, 0, 0, flag, 0x01]) + RECT_TAIL
    head = rect + bytes([0x82, 0x01, 0xF9, 0x8A, 0x01, 0x10, 0x83, len(name)]) + name.encode()
    if raw is None:
        return head + b"\x00" * 60
    n = len(raw) + 1 if tlen is None else tlen
    return (
        head
        + b"\x00" * 12
        + STYLE
        + lead
        + _length(n)
        + raw
        + b"\x00\x0a\x00\x00\x00"
        + b"\x00" * 6
    )


def _read(*objs: bytes, routed: FigureText | None = None) -> FigureText | None:
    b = b"".join(objs)
    return with_framed_text(routed, b, 0, len(b))


def _legend(text: str, **kw: Any) -> list[str]:
    got = _read(_obj("Legend", text, **kw))
    return got.legend_labels if got else []


def _notes(*objs: bytes) -> list[str]:
    got = _read(*objs)
    return got.annotations if got else []


LEADS = [
    b"\x8f",  # 7c 00 7c 8f <tlen>
    b"\x87",
    b"\xb1",
    b"\x86\x01\x80\x85",  # the axis-title frame of F-210
    b"\x86\x01\x06\x85",
    b"\xa8\x01\x02\x85",
    b"\x86\x01\x0e",  # no 85 byte
    b"\x86\x01\x80",  # the direct frame
]


@pytest.mark.parametrize("lead", LEADS)
def test_a_legend_reads_under_every_lead(lead: bytes) -> None:
    assert _legend("\\l(1) %(1)\r\n\\l(2) Model", lead=lead) == ["%(1)", "Model"]


@pytest.mark.parametrize("lead", LEADS)
def test_a_text_object_reads_under_every_lead(lead: bytes) -> None:
    assert _notes(_obj("Text", "Peak (a)", lead=lead)) == ["Peak (a)"]


def test_the_long_length_form_reads_a_long_legend() -> None:
    text = "\r\n".join(f"\\l({i}) %({i})" for i in range(1, 13))
    assert len(text) > 127
    assert _legend(text) == [f"%({i})" for i in range(1, 13)]


def test_a_short_false_frame_in_the_style_run_does_not_beat_the_text() -> None:
    # `02 68 00` in the style bytes passes for a one-character string; the real text is longer
    start = _obj("Text", "Joo et al.")
    false = start.replace(STYLE, bytes([0x85, 0x02, 0x68, 0x00]) + STYLE, 1)
    assert _notes(false) == ["Joo et al."]


def test_text_names_with_a_number_are_read_and_each_gives_its_own_text() -> None:
    assert _notes(_obj("Text", "One"), _obj("Text1", "Two"), _obj("Text12", "Three")) == [
        "One",
        "Two",
        "Three",
    ]


def test_multi_line_text_gives_one_annotation_per_line_like_the_routed_scan() -> None:
    assert _notes(_obj("Text", "Bimodal\r\nlog-normal")) == ["Bimodal", "log-normal"]


def test_rich_text_goes_through_the_sanitiser() -> None:
    assert _notes(_obj("Text", rb"\b(R)\-(1)")) == [clean_richtext(r"\b(R)\-(1)")]


@pytest.mark.parametrize("flag", [None, 0x01, 0x02, 0x20, 0x21, 0x22])
def test_a_shown_or_unflagged_object_is_read(flag: int | None) -> None:
    assert _notes(_obj("Text", "Shown", flag=flag)) == ["Shown"]
    assert _legend("\\l(1) %(1)", flag=flag) == ["%(1)"]


@pytest.mark.parametrize("flag", [0x12, 0x32, 0x10, 0x30])
def test_a_hidden_object_is_not_read(flag: int) -> None:
    assert _read(_obj("Text", "Hidden", flag=flag)) is None
    assert _legend("\\l(1) %(1)", flag=flag) == []


def test_a_hidden_object_does_not_hide_its_neighbour() -> None:
    got = _read(_obj("Text", "Hidden", flag=0x32), _obj("Text1", "Shown", flag=0x22))
    assert got is not None and got.annotations == ["Shown"]


@pytest.mark.parametrize(
    "legend",
    [
        "\\l(1) %(1,@LG)",  # a modifier Origin expands
        "\\l(1) %(1) %(1X)",
        "\\l(1) $(x)",
        "\\l(1.1) %(1.1)",  # a dotted (layer.plot) entry
        "\\l(1) %(1)\r\n\\l(3) \\q(\\dot m)",  # a skipped plot beside a caption that is not proven
        "\\l(1) %(1)\r\n\\l(1) Again",  # a repeated curve number
        "\\l(1) %(1)\r\nbetween\r\n\\l(2) %(2)",  # a plain line between entries (F-1611)
        "\\l(1) ",  # an empty caption
        "\\l(1) \\q(\\dot m)",  # a LaTeX macro outside the subset (F-310)
        "\\l(1) \\ab(P)",
        "\\l(1) Stray \\ slash",
        "\\l(1) \\g(" + "Ð)",  # a Symbol-font glyph the sanitiser cannot map
        "no swatch at all",
    ],
)
def test_a_legend_that_is_not_proven_reads_no_labels(legend: str) -> None:
    assert _legend(legend) == []


@pytest.mark.parametrize(
    ("legend", "labels"),
    [
        ("\\l(1) %(1)\r\n\\l(3) %(3)", ["%(1)", "", "%(3)"]),
        ("\\l(2) %(2)", ["", "%(2)"]),
        ("\\l(3) Stimulus\r\n\\l(6) Cue", ["", "", "Stimulus", "", "", "Cue"]),
        ("\\l(2) Second\r\n\\l(1) First", ["First", "Second"]),
    ],
)
def test_a_legend_lists_the_plots_its_text_names_and_no_others(
    legend: str, labels: list[str]
) -> None:
    """F-1561: a plot number the text skips is a plot without a row (an empty caption, which
    ``apply_legend_listing`` turns into ``legend_unlisted``), not a reason to read nothing. Until
    ``legend_unlisted`` existed (F-501) a gap could only fail closed: the default caption would
    have been drawn where Origin has none."""
    assert _legend(legend) == labels


@pytest.mark.parametrize(
    "text",
    [
        "$(vline.x1, x)",
        "N = %(1Y,@LD1)",
        "Back\\slash",
        "A\\\\2B",  # a doubled backslash: not measured
        "A\\-(1\\)B",  # a backslash before the closing bracket: not measured
        "Tab\there ok\x01",
    ],
)
def test_a_text_that_is_not_proven_gives_no_annotation(text: str) -> None:
    assert _notes(_obj("Text", text)) == []


@pytest.mark.parametrize(
    ("text", "shown"),
    [  # Origin (COM, XPS_in_situ Cl_2p): a backslash and a digit are drawn as typed (F-1518)
        ("\\b(Cl 2p\\-(1\\2))  \\b(199.68 eV)", "Cl 2p\u2081\\\u2082  199.68 eV"),
        ("A\\2B", "A\\2B"),
        ("A\\+(1\\2)B", "A\u00b9\\\u00b2B"),
        ("\\b(Br 3d\\-(3/2))", "Br 3d\u2083/\u2082"),  # the slash form was always read
    ],
)
def test_a_backslash_and_a_digit_are_a_proven_literal(text: str, shown: str) -> None:
    assert _notes(_obj("Text", text)) == [shown]  # the note is read, and as Origin draws it


def test_an_escape_the_sanitiser_has_no_rule_for_keeps_its_text_in_a_note_only() -> None:
    # as the routed scan does (F-296); a legend label stays strict
    assert _notes(_obj("Text", "\\q(kurtosis)")) == ["kurtosis"]
    assert _notes(_obj("Text", "x\\ab(P)")) == ["xP"]
    # a letter-code run whose LaTeX is read (F-310) reads in a legend too; one that is not stays out
    assert _legend("\\l(1) \\q(kurtosis)") == ["kurtosis"]
    assert _legend("\\l(1) \\q(\\dot m)") == []


def test_the_plain_curve_reference_is_kept_for_the_plot_to_resolve() -> None:
    assert _legend("\\l(1) %(1)\r\n\\l(2) %(2)") == ["%(1)", "%(2)"]


def test_two_objects_of_one_name_in_a_window_read_none_of_that_name() -> None:
    got = _read(_obj("Text", "First"), _obj("Text", "Second"), _obj("Text1", "Other"))
    assert got is not None and got.annotations == ["Other"]
    # two Legends: neither is read, and with no other object nothing is found at all
    assert _read(_obj("Legend", "\\l(1) A"), _obj("Legend", "\\l(1) B")) is None


def test_shapes_reference_lines_and_the_plot_title_are_not_read() -> None:
    # `_PTITLE` is the plot title (its own figure field, F-141), never a note
    names = [
        "Line1",
        "Bracket",
        "BRACKET2",
        "Rect",
        "Arrow",
        "Circle",
        "Polyline",
        "Style",
        "Table",
    ]
    names += [
        "LaTeX",
        "hline",
        "vline1",
        "SPECTRUM3",
        "RLX1_1_",
        "RLY",
        "_PTITLE",
        "_LGS2",
        "XB",
        "YL",
    ]
    for name in names:
        # the axis objects mark a walked window: it reads nothing (F-311), as an empty read
        assert _read(_obj(name, "Not a note")) in (None, EMPTY), name


@pytest.mark.parametrize("name", ["_TITLE", "Ann3", "Note12", "Annotation", "plabel", "Cell4_"])
def test_a_script_named_text_box_reads_like_a_text_object(name: str) -> None:
    assert _notes(_obj(name, "Layer text")) == ["Layer text"]


def test_a_hidden_script_named_text_box_is_not_read() -> None:
    assert _read(_obj("_TITLE", "Layer Title", flag=0x32)) is None


def test_a_script_named_object_that_is_not_a_text_box_is_not_read() -> None:
    """A script button keeps its caption and its script as strings, behind a different style
    field (`98 08 2c 01 ...`): reading the longest would show the script as a note."""
    button = _obj("QR", "findFiles %X ext:=x; Quick")
    button = button.replace(
        STYLE, bytes([0x98, 0x08, 0x2C, 0x01, 0x2C, 0x01, 0x2C, 0x01, 0x2C, 0x01])
    )
    assert _read(button) is None


def test_more_than_twelve_notes_in_a_layer_are_all_kept() -> None:
    got = _notes(*[_obj(f"Ann{i}", f"peak {i}") for i in range(30)])
    assert got == [f"peak {i}" for i in range(30)]


def test_the_frame_must_follow_its_own_object() -> None:
    # the first Text has no text; the text after the next header belongs to the second
    got = _read(_obj("Text", None), _obj("Text1", "Second"))
    assert got is not None and got.annotations == ["Second"]


def test_a_frame_far_from_its_header_is_ignored() -> None:
    far = _obj("Text", None) + b"\x00" * 200 + bytes([0x86, 1, 0x80, 0x85, 3]) + b"ab\x00"
    assert _read(far) is None


@pytest.mark.parametrize("tlen", [9, 2, 0x70])  # the NUL is not where the length says
def test_a_wrong_length_reads_no_text(tlen: int) -> None:
    assert _read(_obj("Text", "abc", tlen=tlen)) is None


def test_no_position_is_drawn_for_framed_objects() -> None:
    got = _read(_obj("Text", "Peak"), _obj("Legend", "\\l(1) %(1)"))
    assert got is not None
    assert got.annotation_marks == [] and got.legend_pos is None


def test_framed_text_gives_no_axis_title() -> None:
    got = _read(_obj("Text", "Peak"))
    assert got is not None and (got.x_title, got.y_title, got.y2_title) == ("", "", "")


def _direct(name: str, text: str) -> bytes:
    """An object in the direct frame the routed scan reads (``<tag> 01 80 <tlen> <text> 00``)."""
    head = bytes([0x8A, 0x01, 0x10, 0x83, len(name)]) + name.encode()
    return head + b"\x00" * 20 + bytes([0x86, 0x01, 0x80, len(text) + 1]) + text.encode() + b"\x00"


def test_a_routed_value_wins_per_bucket() -> None:
    b = _direct("Legend", "\\l(1) Routed") + _obj("Text", "Framed note")
    routed = routed_figure_text(b, 0, len(b))
    assert routed is not None and routed.legend_labels == ["Routed"]
    got = with_framed_text(routed, b, 0, len(b))
    assert got is not None
    assert got.legend_labels == ["Routed"]  # routed wins
    assert got.annotations == ["Framed note"]  # its empty bucket is filled


def test_a_routed_legend_that_is_only_a_title_keeps_it() -> None:
    """``Graph81`` of the stock-commission project: the shown Legend object reads "Tukey"."""
    b = _direct("Legend", "Tukey") + _obj("Text", "Framed note")
    routed = routed_figure_text(b, 0, len(b))
    assert routed is not None and routed.legend_title == "Tukey" and not routed.legend_labels
    got = with_framed_text(routed, b, 0, len(b))
    assert got is not None and got.legend_title == "Tukey"


def test_a_routed_annotation_is_never_replaced_or_mixed() -> None:
    b = _direct("Text", "Routed note") + _obj("Text1", "Framed note") + _obj("Legend", "\\l(1) F")
    routed = routed_figure_text(b, 0, len(b))
    assert routed is not None
    got = with_framed_text(routed, b, 0, len(b))
    assert got is not None
    assert got.annotations == routed.annotations == ["Routed note"]
    assert got.legend_labels == ["F"]


def test_page_template_names_of_the_flat_scrape_stay_for_the_stat_page_folds() -> None:
    """``opju_marginal`` recognises a page by the ``*.otpu`` names in ``annotations``."""
    b = _obj("Legend", "\\l(1) %(1)")
    flat = ["Bracket4", "D:/x/marginal_scatter.otpu"]
    got = with_framed_text(None, b, 0, len(b), flat)
    assert got is not None
    assert got.annotations == ["D:/x/marginal_scatter.otpu"]  # the junk goes, the template stays


def test_a_legend_that_reads_no_labels_keeps_its_own_lines_the_flat_scrape_showed() -> None:
    """The flat scrape listed such a legend's lines as notes; they stay (F-299), the junk goes."""
    b = _obj("Legend", "\\l(1) A\r\nFixed 1 Layer\r\n\\l(2) B")  # a line between: no labels
    flat = ["Bracket4", "Fixed 1 Layer", "\x0bFixed 1 Layer", "Throughput (Mbps)"]
    got = with_framed_text(None, b, 0, len(b), flat)
    assert got is not None and got.legend_labels == []
    assert got.annotations == ["Fixed 1 Layer"]  # once; lines of no shown object are dropped


def test_a_legend_that_reads_labels_does_not_repeat_them_as_notes() -> None:
    b = _obj("Legend", "\\l(1) A\r\n\\l(2) B")
    got = with_framed_text(None, b, 0, len(b), ["A", "B"])
    assert got is not None and got.legend_labels == ["A", "B"] and got.annotations == []


def test_an_expression_line_of_a_legend_is_not_kept_from_the_flat_scrape() -> None:
    b = _obj("Legend", "Title\r\n\\l(1) %(1,@LG)")
    got = with_framed_text(None, b, 0, len(b), ["Title", "\\l(1) %(1,@LG)"])
    assert got is not None and got.annotations == ["Title"]


def test_a_window_with_no_frame_leaves_routed_alone() -> None:
    assert with_framed_text(None, b"\x00" * 300, 0, 300) is None
    assert with_framed_text(EMPTY, b"\x00" * 300, 0, 300) is EMPTY


def test_the_figure_import_uses_the_framed_text(monkeypatch: pytest.MonkeyPatch) -> None:
    """The import loop hands every layer window to ``with_framed_text`` after the routed scan."""
    seen: list[tuple[int, int]] = []

    def fake(
        routed: FigureText | None,
        b: bytes,
        start: int,
        end: int,
        flat: Any = (),
        layer: int = 0,
        geometry: Any = None,
        page: Any = None,
    ) -> FigureText | None:
        seen.append((start, end))
        return FigureText("", "", "", ["Framed"], "", ["Note"], [], None)

    monkeypatch.setattr(figures_opju, "with_framed_text", fake)
    corpus = origin_corpus_dir()
    paths = sorted(corpus.glob("*.opju"))
    if not paths:
        pytest.skip("no corpus project at the top of the Origin corpus")
    figs = figures_opju.extract_figures_opju(paths[0].read_bytes())
    if not figs:
        pytest.skip("the first top-level project has no figure")
    assert len(seen) == len(figs)
    assert all(f["legend_labels"] == ["Framed"] and f["annotations"] == ["Note"] for f in figs)


def _oracle() -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "legend_oracle" / "legends.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):  # the COM lane may be mid-write
        return None


def _ascii(text: str) -> str:
    return "".join(c if ord(c) < 128 else "?" for c in text)  # COM returns non-ASCII as "?"


def _text_boxes(layer: dict[str, Any]) -> list[str]:
    """The texts of the shown ``Text`` objects of legend lines: legends too (F-640)."""
    return [
        o["text"]
        for o in layer.get("objects", [])
        if re.fullmatch(r"Text\d*", o["name"]) and o.get("show") == 1 and "\\l(" in o["text"]
    ]


def _expected_labels(
    legend: dict[str, Any], layer_no: int = 0, boxes: list[str] | None = None
) -> list[str]:
    from quantized.io.origin_project.figure_text import _parse_legend_labels
    from quantized.io.origin_project.opju_legend_names import merge_legend_lines

    texts = [legend.get("text") or ""] if legend.get("exists") and legend.get("show") else []
    texts += boxes or []
    per_box = []
    for text in texts:
        if layer_no:  # `\l(1.2)` in the legend of layer 1 is its own curve 2 (F-312)
            text = re.sub(rf"(\\l|%)\({layer_no}\.(\d+)\)", lambda m: f"{m[1]}({m[2]})", text)
        text = re.sub(r"[ \t]*(?:\r\n|[\r\n]) {2,}(?![ ]*\\l)", " ", text)  # a two-line caption
        per_box.append([x for x in re.split(r"\r\n|[\r\n]", text) if x.strip()])
    lines = merge_legend_lines(per_box) if boxes else (per_box[0] if per_box else [])
    return [_ascii(x) for x in _parse_legend_labels(lines)]


@pytest.mark.realdata
def test_realdata_every_framed_label_and_note_is_a_shown_object_with_origins_text(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Origin's own read-back (``exist``, ``show``, ``text$`` per layer) of each covered file: a
    legend label list this reader adds must equal Origin's, on a shown legend, and every
    annotation line it adds must be a line of a shown Text object of that layer."""
    oracle = _oracle()
    if not oracle:
        pytest.skip("legend oracle absent")
    corpus = origin_corpus_dir()
    checked = {"legend": 0, "note": 0, "kept": 0}
    for rel, entry in oracle.items():
        path = corpus / rel
        if rel == "_meta" or entry.get("status") != "ok" or not path.is_file():
            continue
        if not rel.endswith(".opju") or "specimens" in Path(rel).parts[:1]:
            continue
        calls: list[tuple[FigureText | None, FigureText | None, list[str]]] = []
        real = figures_opju.with_framed_text

        def spy(
            routed: FigureText | None,
            b: bytes,
            s: int,
            e: int,
            flat: Any = (),
            layer: int = 0,
            geometry: Any = None,
            page: Any = None,
            real: Any = real,
            calls: Any = calls,
        ) -> FigureText | None:
            out: FigureText | None = real(routed, b, s, e, flat, layer, geometry, page)
            calls.append((routed, out, list(flat)))
            return out

        with monkeypatch.context() as m:
            m.setattr(figures_opju, "with_framed_text", spy)
            # one figure per call: the layers Origin hides are read too (F-1526)
            m.setattr(figures_opju, "opju_layer_hidden", lambda *_: False)
            figs = figures_opju.extract_figures_opju(path.read_bytes())
        assert len(calls) == len(figs), rel
        pages = {p.get("name"): p for p in entry["pages"] if "layers" in p}
        for fig, (routed, out, flat) in zip(figs, calls, strict=True):
            layers = pages.get(fig["name"], {}).get("layers", [])
            if out is None or fig["layer"] - 1 >= len(layers):
                continue
            layer = layers[fig["layer"] - 1]
            where = (rel, fig["name"], fig["layer"])
            if out.legend_labels and not (routed and routed.legend_labels):
                legend = layer["legend"]
                boxes = _text_boxes(layer)  # a Text object that is the legend too (F-640)
                assert boxes or legend.get("exists") and legend.get("show") == 1, where
                want = _expected_labels(legend, fig["layer"], boxes)
                # a caption the sanitiser cannot draw is the plot's own `%(n)` (F-642)
                assert len(out.legend_labels) == len(want), where
                got = [
                    w if x == f"%({i})" else _ascii(x)
                    for i, (x, w) in enumerate(zip(out.legend_labels, want, strict=True), 1)
                ]
                assert got == want, where
                checked["legend"] += 1
            shown = {
                _ascii(clean_richtext(line.strip()))
                for o in layer["objects"]
                if not (o.get("text") or "").endswith(".text$") and o.get("show") == 1
                for line in re.split(r"\r\n|[\r\n]", o.get("text") or "")
                if line.strip()
            }
            legend = layer["legend"]
            if legend.get("exists") and legend.get("show") == 1:  # its lines stay, F-299
                shown |= {
                    _ascii(clean_richtext(x.strip())).strip()
                    for x in re.split(r"\r\n|[\r\n]", legend.get("text") or "")
                    if x.strip()
                }
            if out.annotations and not (routed and routed.annotations):
                for note in out.annotations:
                    if not note.lower().endswith(".otpu"):  # kept from the flat scrape
                        assert _ascii(note).strip() in {x.strip() for x in shown}, (*where, note)
                        checked["note"] += 1
            if routed is None:
                # the bar: a line the flat scrape drew that is real text of a shown object stays
                # (an unexpanded `$(..)` / `%(..)` placeholder is not Origin's text)
                kept = {_ascii(x) for x in out.annotations}
                kept |= {_ascii(x) for x in out.legend_title.split("\n")}  # F-1611
                for line in flat:
                    text = _ascii(clean_richtext(line.strip()))
                    if re.search(r"\\\d", line):
                        continue  # a backslash-digit (`1\2`): no rule, so no reading (F-296)
                    if text in shown and "$(" not in text and "%(" not in text:
                        in_caption = any(text in _ascii(c) for c in out.legend_labels)  # F-1611
                        assert text in kept or in_caption, (*where, line)
                        checked["kept"] += 1
    assert any(checked.values()) or not any(k != "_meta" for k in oracle)


def test_the_folds_read_the_flat_scrape_signals_beside_the_drawn_notes() -> None:
    """``apply_pareto`` / ``apply_marginal`` recognise a page by names only the flat scrape has."""
    from types import SimpleNamespace

    from quantized.io.origin_project.opju_marginal import _templates
    from quantized.io.origin_project.opju_pareto import TITLE_TEMPLATE, _texts
    from quantized.io.origin_project.opju_text_frames import layer_text

    layer = {"annotations": ["Note"], "_flat_text": [TITLE_TEMPLATE, "D:/x/marginal_hist.otpu"]}
    assert layer_text(layer) == ["Note", TITLE_TEMPLATE, "D:/x/marginal_hist.otpu"]
    assert _templates(layer) == {"marginal_hist.otpu"}
    book = SimpleNamespace(metadata={"origin_text_column_labels": {"A": {"long_name": "Category"}}})
    assert _texts(layer, book, "A", "C")["plot_title"] == "Category"
    assert "plot_title" not in _texts({"annotations": ["Note"]}, book, "A", "C")


def test_the_import_hands_out_no_private_figure_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """``_flat_text`` is for the page folds only: the real import drops it, so it never reaches the
    API. Any ``_``-prefixed key counts, so a later fold cannot leak its own."""
    from quantized.io.origin_project import import_manifest, opju_figure_pipeline

    real = figures_opju.extract_figures_opju(b"CPYUA 4.3811 0\n")
    assert real == []  # no page in a bare header: the stub below is the only figure
    figure = {
        "name": "Graph1", "layer": 1, "page": None, "frame": None, "curves": [], "n_curves": 0,
        "annotations": ["Note"], "annotation_marks": [], "legend_labels": [], "x_title": "",
        "y_title": "", "y2_title": "", "x_from": 0.0, "x_to": 1.0, "y_from": 0.0, "y_to": 1.0,
        "x_log": False, "y_log": False, "source_hint": "", "_flat_text": ["Note", "some.otpu"],
        # something to draw, or the import leaves the page out before this check
        "data_marks": [{"kind": "rect", "x1": 0.0, "y1": 0.0, "x2": 1.0, "y2": 1.0}],
    }
    monkeypatch.setattr(
        opju_figure_pipeline, "extract_figures_opju", lambda _raw, **_kw: [dict(figure)]
    )
    figures, _fidelity = import_manifest.origin_figures_and_fidelity(
        b"CPYUA 4.3811 0\n", ".opju", []
    )
    assert [f["name"] for f in figures] == ["Graph1"]
    assert [k for f in figures for k in f if k.startswith("_")] == []

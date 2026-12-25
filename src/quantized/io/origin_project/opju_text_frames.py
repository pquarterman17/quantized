"""Legend and ``Text`` objects of a ``.opju`` layer whose text the routed scan misses (F-290).

**The gap.** ``opju_figure_text.routed_figure_text`` reads a text object's text only
from the direct frame ``<tag> 01 80 <tlen> <text> 00``. A file written by the newer
Origin (2026b) frames the same text differently, so every ``Legend`` and ``Text``
object of such a layer was invisible: the figure drew no legend labels and no
annotations (``opju_axis_frames`` closed the same gap for axis titles, F-210).

**The frame.** Whatever the lead bytes (F-290 lists them: ``86 01 80 85``, ``86 01 06 85``,
``7c 00 7c 8f``, ``81 01 06 b1`` ...), the text is a length-prefixed, NUL-terminated string in
the object's field run: ``<tlen> <text> 00`` with ``tlen`` one byte (``02``-``7f``, text and
NUL) or two (``<lo|80> <hi>``, ``tlen = (lo & 7f) | hi << 7``). Of the strictly valid frames
(UTF-8, no control character but CR LF TAB) that start within ``_WINDOW`` bytes of the name
header and end before the next header, the LONGEST is the text (F-291): style bytes can pass
for a short frame, but none can span a style byte.

**What is read.** The object named ``Legend`` / ``legend``, every ``Text`` / ``Text<N>``, and
every script-named text box (``_TITLE``, ``Note<N>``, ``Ann<N>``, ``Cell<N>_`` ...): an object
whose name is not a shape, a reference line, storage, an axis or ``_PTITLE`` (the plot title,
mapped to its own field by ``opju_page_titles``, F-141), and whose frame follows the text-box
style field ``98 07`` within 24 bytes (a script button keeps a caption and a script behind
``98 08`` and reads nothing). ``Line*`` objects are not read (the oracle's text for a line is
its expression, not a caption). A window with two objects of one name reads none for it.

**Visibility.** A rectangle record ``88 00 <n> 00 00 <flag> 01`` within 26 bytes before the
header, when present, holds ``flag``; bit ``10`` means hidden (F-214: 1,097 hidden axis-title
objects, no exception). The 2,577 Text and Legend objects with a unique header all read
``show`` = 1 from Origin: 1,885 have no record, the rest carry flag ``01`` / ``02`` / ``20`` /
``21`` / ``22``. A hidden object reads nothing.

**Fail closed.** A legend reads no labels, and a text object no annotation, for:

- a ``%(`` that is not the plain ``%(<n>)`` curve reference, any ``$(`` (Origin expands them
  and the plot cannot);
- a backslash that opens no escape the sanitiser knows (a legend label; a note also takes a
  letter-code run ``\\q(``, ``\\ab(``, ``\\=(`` as the routed scan does, F-296), a ``\\g(`` run
  with a character outside printable ASCII, or a rendered text with a backslash or control left;
- a legend that has a title line, a dotted ``\\l(layer.plot)`` entry, an empty caption or a
  repeated curve number. A number the text skips is a plot the legend does not list: it gets an
  empty caption and no row (F-1561).

**Precedence.** What the routed scan decoded wins (per bucket); this fills only a bucket it
left empty.

**A legend that reads no labels** draws nothing, so the lines of its own frame that the flat
scrape had listed as notes stay, once each (F-299).

**Position.** A framed object gets a position only when ``opju_text_marks.framed_mark`` (a note) or
``framed_position`` (a legend) proves it (F-335 to F-339, F-365): attach mode 0, a left anchor or
a proven centre anchor, a recognised rotation of 0, a box inside the layer's frame. Every other
object stays a listed note (no ``annotation_marks`` entry) and a legend stays without
``legend_pos``, as before (F-293). A note pinned to the PAGE that no frame holds is also handed up
as a ``page_notes`` candidate (F-366), which ``opju_page_notes`` pins to a panel.

Pure library: bytes in, strings out.
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.io.origin_project.annotation_marks import _AUTO_TITLE, _clean_annotations
from quantized.io.origin_project.figure_text import (
    _LEGEND_SEG_RE,
    _iter_legend_entries,
)
from quantized.io.origin_project.legend_place import columns_of, record_above
from quantized.io.origin_project.opju_axis_frames import _ESCAPE, _SYMBOL_RUN
from quantized.io.origin_project.opju_figure_text import FigureText, _object_headers
from quantized.io.origin_project.opju_legend_names import (
    adopted_legends,
    merge_legend_lines,
    split_legend_boxes,
)
from quantized.io.origin_project.opju_legend_offpage import legend_off_page
from quantized.io.origin_project.opju_legend_order import legend_order
from quantized.io.origin_project.opju_legend_plain_lines import split_plain_lines
from quantized.io.origin_project.opju_note_look import note_look
from quantized.io.origin_project.opju_text_marks import (
    Geometry,
    framed_mark,
    framed_position,
    leaves_frame,
    page_candidate,
)
from quantized.io.origin_project.opju_text_records import record_at, text_look, text_records
from quantized.io.origin_project.origin_richtext import clean_richtext, digit_escapes, latex_runs

__all__ = ["layer_text", "with_framed_text"]

_WINDOW = 128  # bytes after a header searched for its text (measured 48-81)
# Objects that are not text boxes (the oracle's ``text$`` of each is its expression, never a
# caption), reference lines, internal storage, the axes, and ``_PTITLE``: the plot title, which
# ``opju_page_titles`` maps to its own figure field (F-141) and must not repeat as a note.
_NOT_TEXT = re.compile(
    r"(Line|Bracket|BRACKET|Rect|Arrow|Circle|Polyline|Style|Table|LaTeX|hline|vline|_PTITLE)\d*\Z"
    r"|SPECTRUM|RL[XY]|_LGS|__|(XB|YL|YR|XT|OB|OL|OR|3D|X1|X2)\Z"
)
# annotation lines per layer: the routed scan's 12 cut real labels
_MAX_NOTES = 256
# the layer's own framework objects: the four axes of a 2D layer, the GL object of a 3D one
_LAYER_OBJECTS = frozenset({"XB", "YL", "YR", "XT", "__O3DGL"})
_TEXT_NAME = re.compile(r"Text\d*\Z")
_BOX = bytes([0x98, 0x07])  # the style field every text box carries just before its text
_BOX_SPAN = 24
# an escape the sanitiser has no rule for: a letter code (`\q(`, `\ab(`, `\=(`) opening a run
_ANY_ESCAPE = re.compile(_ESCAPE.pattern + r"|\\[A-Za-z=]{1,2}\d*\(")
_CTRL_OK = "\r\n\t"
_RECT = re.compile(rb"\x88\x00.\x00\x00(.)\x01", re.DOTALL)
_HIDDEN = 0x10  # the flag bit of a hidden object (F-214)
_PRE = 26  # bytes before a header searched for the rectangle record


def _body(b: bytes, p: int, tlen: int, stop: int) -> str | None:
    """The text of the ``tlen`` bytes at ``p`` (NUL last) when they are a strict string."""
    q = p + tlen
    if tlen < 2 or q > stop or b[q - 1] != 0:
        return None
    try:
        text = b[p : q - 1].decode("utf-8")
    except UnicodeDecodeError:
        return None
    if any(unicodedata.category(c).startswith("C") and c not in _CTRL_OK for c in text):
        return None
    return text


def _frame_text(b: bytes, start: int, stop: int, last: int) -> tuple[int, str] | None:
    """The longest strict length-prefixed string in the field run (module docstring).

    A frame starts in ``b[start:last)`` and ends before ``stop``; the earliest wins a tie.
    """
    best: tuple[int, str] | None = None
    for i in range(start, min(last, stop - 2)):
        n = b[i]
        if n < 0x80:
            text = _body(b, i + 1, n, stop)
        else:
            text = _body(b, i + 2, (n & 0x7F) | b[i + 1] << 7, stop)
        if text is not None and (best is None or len(text) > len(best[1])):
            best = (i, text)
    return best


def _visible(b: bytes, pos: int) -> bool:
    """Whether the object whose name header is at ``pos`` is not hidden (module docstring)."""
    found = list(_RECT.finditer(b, max(0, pos - _PRE), pos))
    return not found or not found[-1].group(1)[0] & _HIDDEN


def _plain(text: str, known_escapes: bool = True) -> bool:
    """Whether ``text`` is one the sanitiser renders as Origin does (module docstring).

    ``known_escapes`` False lets an escape the sanitiser has no rule for through (it keeps the
    inner text), as the routed scan does for every annotation (F-296).
    """
    stripped = re.sub(r"%\(\d+\)", "", text)
    if "%(" in stripped or "$(" in stripped:
        return False
    pattern = _ESCAPE if known_escapes else _ANY_ESCAPE
    runs = latex_runs(text)  # a read \q(LaTeX) run accounts for its own backslashes (F-310)
    literal = digit_escapes(text)  # `\2` is a backslash and a digit, drawn as typed (F-1518)
    accounted = {m.start() for m in pattern.finditer(text)} | {i for i, _ in runs} | set(literal)
    if text.count("\\") != len(accounted) + sum(inner for _, inner in runs):
        return False
    if any(not c.isascii() for run in _SYMBOL_RUN.findall(text) for c in run):
        return False
    shown = clean_richtext(text)
    bad = shown.count("\\") != len(literal) or any(
        unicodedata.category(c).startswith("C") for c in shown
    )
    return not bad


def _own_layer(lines: list[str], layer: int) -> list[str]:
    """``lines`` with the legend's references to its OWN layer written as plain curve numbers.

    ``\\l(1.2) %(1.2)`` in the legend of layer 1 is curve 2 of that layer, which ``\\l(2) %(2)``
    says too (Origin's picture of ``fig_data`` in ``falcon-sqh.../figures.opju`` draws the
    legend of layer 1 with the names of its curves 1 and 2, F-312). A reference to another layer
    stays dotted, so the legend still fails closed.
    """
    if layer < 1:
        return lines
    own = re.compile(rf"(\\l|%)\({layer}\.(\d+)\)")
    return [own.sub(r"\1(\2)", t) for t in lines]


def _legend_labels(lines: list[str], layer: int = 0, gaps: bool = False) -> list[str]:
    """The dense captions of one legend's lines, ``[]`` when any must fail closed.

    The plot numbers may skip some (F-1561): a legend lists the plots its text names and no
    others, so the plots it does not name get an empty caption, which the legend drops as a row
    (``opju_legend_presence``, F-501). A repeated number still fails closed.

    ``gaps`` (a Text object adopted as the legend, F-642): a caption that cannot be drawn becomes
    ``%(n)``. On a Legend object such a caption fails the whole legend closed, as before.
    """
    lines = _own_layer(lines, layer)
    segs = [s for t in lines for s in _LEGEND_SEG_RE.split(t) if s.strip()]
    entries = list(_iter_legend_entries(lines))
    if not entries or len(entries) != len(segs) or any(e[0] is not None for e in entries):
        return []
    numbers = [n for _, n, _ in entries]
    if len(set(numbers)) != len(numbers):
        return []
    out = [""] * max(numbers)
    for _, n, raw in entries:
        if raw.strip() and _plain(raw):
            out[n - 1] = clean_richtext(raw.strip())
        elif gaps:
            # a caption the sanitiser cannot draw as Origin does (LaTeX, empty, `$(`) falls back
            # to the plot's own default caption `%(n)`: the row stays, the text is not guessed
            out[n - 1] = f"%({n})"
        else:
            return []
    return out


def _lines(raw: str) -> list[str]:
    return [line for line in re.split(r"\r\n|[\r\n]", raw) if line.strip()]


def _text_legend_mark(
    rec: Any, lines: list[str], geometry: Geometry | None, page: tuple[int, int] | None
) -> dict[str, Any] | None:
    """The annotation mark of a Legend that holds only plain text, or ``None`` (F-1340).

    Every line must be plain (no ``\\l(`` sample, no ``%(`` reference, no ``\\c`` / ``\\p`` run,
    no escape the sanitiser has no rule for): a legend of curve entries is read through its
    labels, never through here. The place is the note's (``framed_mark``): the anchor names the
    box's corner, so a right-anchored legend ends at its point whatever width the app draws.
    """
    if not lines or not all(
        _plain(t) and not re.search(r"\\[lcp]\d*\(|%\(", t) for t in lines
    ):
        return None  # a line coloured or sized by its own escape is not one note's look
    where = framed_mark(rec, geometry, page)
    shown = [clean_richtext(t) for t in _clean_annotations(lines)]
    text = "\n".join(t for t in shown if t.strip())
    if where is None or not text:
        return None
    off = geometry is not None and leaves_frame(where[0], where[1], geometry)
    return (
        {"text": text, "x": where[0], "y": where[1]}
        | ({"anchor": where[2]} if where[2] != "tl" else {})
        | ({"off_frame": True} if off else {})
        | note_look(rec)
    )


def _framed(
    b: bytes,
    start: int,
    end: int,
    layer: int = 0,
    geometry: Geometry | None = None,
    page: tuple[int, int] | None = None,
) -> tuple[FigureText, list[str]] | None:
    """The framed text of one layer window and the plain lines of a legend that read no labels.

    Those lines are the legend's own text, which the flat scrape listed as notes; the caller keeps
    exactly the flat lines among them (F-299).
    """
    headers = _object_headers(b, start, end)
    records = text_records(b, start, end)
    names = [n for _, n in headers]
    adopted_at = {pos for pos, _ in adopted_legends(headers, records)}  # F-640
    boxes: list[tuple[Any, list[str], bool]] = []  # a legend box: record, lines, adopted
    labels: list[str] = []
    notes: list[str] = []
    legend_lines: list[str] = []
    marks: list[dict[str, Any]] = []
    page_notes: list[dict[str, Any]] = []
    legend_pos: dict[str, float] | None = None
    apart: list[dict[str, Any]] = []  # the boxes told apart (F-750)
    order: tuple[int, ...] = ()
    heading = ""  # the legend's plain lines (F-1611)
    legend_note = False  # the one Legend object became a note (F-1370)
    off_page = False  # the one Legend object is wholly off the page (F-1461)
    above: float | None = None
    columns = 1
    found = False
    for i, (pos, name) in enumerate(headers):
        legend = name.lower() == "legend" or pos in adopted_at
        if (not legend and _NOT_TEXT.match(name)) or names.count(name) != 1:
            continue
        stop = headers[i + 1][0] if i + 1 < len(headers) else end
        first = pos + 2 + b[pos + 1] + 2 + len(name)  # past the name field
        frame = _frame_text(b, first, stop, pos + _WINDOW)
        rec = record_at(records, pos, name)
        if frame is None or not (_visible(b, pos) if rec is None else not rec.hidden):
            continue
        at, raw = frame
        if not (legend or _TEXT_NAME.match(name)) and _BOX not in b[at - _BOX_SPAN : at]:
            continue  # a script-named object: only a text box reads (module docstring)
        found = True
        lines = _lines(raw)
        if legend:
            boxes.append((rec, lines, pos in adopted_at))
        elif lines and all(_plain(line, known_escapes=False) for line in lines):
            kept = [t for t in lines if not _AUTO_TITLE.match(t) and "\\l(" not in t]
            notes += kept
            where = framed_mark(rec, geometry, page) if rec is not None else None
            shown = [clean_richtext(t) for t in _clean_annotations(kept)]
            text = "\n".join(t for t in shown if t.strip())
            if where is not None and text and len(marks) < _MAX_NOTES:
                off = geometry is not None and leaves_frame(where[0], where[1], geometry)
                marks.append(
                    {"text": text, "x": where[0], "y": where[1]}
                    | ({"anchor": where[2]} if where[2] != "tl" else {})
                    | ({"off_frame": True} if off else {})
                    | (note_look(rec) if rec is not None else {})
                )
            elif where is None and text and len(page_notes) < _MAX_NOTES:
                if rec is not None and (cand := page_candidate(rec, page)) is not None:
                    page_notes.append({"text": text, **cand, **text_look(rec)})
    if boxes:  # one legend per layer: a Legend object's box first, the boxes merge (F-641)
        if len(boxes) == 1 and not boxes[0][2]:
            off_page = legend_off_page(boxes[0][0], geometry, page)
        boxes.sort(key=lambda box: box[2])
        lines = merge_legend_lines([ln for _, ln, _ in boxes]) if adopted_at else boxes[0][1]
        entries, heading = split_plain_lines(lines, _plain)  # F-1611
        labels = _legend_labels(entries, layer, bool(adopted_at))
        heading = heading if labels else ""
        sole = len(boxes) == 1 and bool(labels)
        order = legend_order(_own_layer(entries, layer)) if sole else ()  # F-872
        if adopted_at and labels and len(boxes) > 1:
            apart = split_legend_boxes(
                [
                    (ln, framed_position(r, True, geometry) if r is not None else None)
                    for r, ln, _ in boxes
                ]
            ) or []
        if not labels:
            legend_lines = [t for t in lines if _plain(t, known_escapes=False)]
            # a legend that is only text (no sample, no entry: Origin draws a framed text box) is
            # a note: it stands where its anchor says (F-1340), whatever corner that is
            first = boxes[0][0]
            if (
                first is not None
                and len(boxes) == 1
                and not boxes[0][2]
                and len(marks) < _MAX_NOTES
                and (mark := _text_legend_mark(first, lines, geometry, page)) is not None
            ):
                marks.append(mark)
                legend_note = True
        elif (first := boxes[0][0]) is not None and (
            spot := framed_position(first, True, geometry)
        ) is not None:
            legend_pos = {"x": spot[0], "y": spot[1]}
        if labels:  # a legend above its frame, and its columns (legend_place)
            columns = columns_of(boxes[0][1])
            if len(boxes) == 1 and (top := record_above(boxes[0][0], geometry, page)) is not None:
                above, legend_pos = top[0], {"x": top[1], "y": top[2]}
    if not found:
        # The window's object table was walked to its end (it lists the layer's own axis or 3D
        # objects) and holds no readable Legend or text box: the layer has no text object, so
        # the flat scrape's strings are properties, GUIDs and palette names, never text (F-311).
        # A window whose table is not recognised (none of those) keeps the flat scrape.
        if _LAYER_OBJECTS.isdisjoint(names):
            return None
        return FigureText("", "", "", [], "", [], [], None), []
    notes = [clean_richtext(a) for a in _clean_annotations(notes)[:_MAX_NOTES]]
    return FigureText(
        "", "", "", labels, heading, notes, marks, legend_pos, tuple(page_notes), tuple(apart),
        order, legend_note, off_page, above, columns,
    ), legend_lines


def with_framed_text(
    routed: FigureText | None,
    b: bytes,
    start: int,
    end: int,
    flat: Sequence[str] = (),
    layer: int = 0,
    geometry: Geometry | None = None,
    page: tuple[int, int] | None = None,
) -> FigureText | None:
    """``routed`` with framed Legend / Text text filling its empty buckets (module docstring).

    ``flat`` is the layer's flat-scrape text. When nothing was routed, the page-template names in
    it (``*.otpu``) stay in ``annotations`` after the read notes: ``opju_marginal`` and the other
    Stat-page folds recognise a page by them (F-297).
    """
    read = _framed(b, start, end, layer, geometry, page)
    if read is None:
        return routed
    framed, legend_lines = read
    if routed is None:
        templates = [t for t in flat if t.lower().endswith(".otpu")]
        # a legend that reads no labels draws nothing, so its own lines the flat scrape listed
        # as notes stay (F-299): the flat line must equal a line of the shown legend frame
        own = {clean_richtext(t).strip() for t in legend_lines}
        kept = [
            t for t in flat if clean_richtext(t).strip() in own and not t.lower().endswith(".otpu")
        ]
        extra: list[str] = []
        for a in _clean_annotations(kept):
            shown = clean_richtext(a)
            if shown not in framed.annotations and shown not in extra:
                extra.append(shown)
        return framed._replace(annotations=[*framed.annotations, *extra, *templates])
    return routed._replace(
        legend_labels=routed.legend_labels or framed.legend_labels,
        legend_title=(
            routed.legend_title
            if routed.legend_labels
            else framed.legend_title or routed.legend_title  # a legend that is only a title
        ),
        annotations=routed.annotations or framed.annotations,
        annotation_marks=routed.annotation_marks if routed.annotations else framed.annotation_marks,
        page_notes=routed.page_notes if routed.annotations else framed.page_notes,
        legend_pos=(
            routed.legend_pos
            if routed.legend_labels and framed.legend_above is None
            else framed.legend_pos
        ),
        legend_above=framed.legend_above,
        legend_columns=framed.legend_columns,
        legend_boxes=framed.legend_boxes,
        legend_order=routed.legend_order if routed.legend_labels else framed.legend_order,
        legend_note=framed.legend_note and not routed.legend_labels,
        legend_off_page=framed.legend_off_page,
    )


def layer_text(layer: Mapping[str, Any]) -> list[str]:
    """Every text line a fold may read as a signal: the drawn annotations plus the flat scrape.

    ``opju_pareto`` (the ``%(1X,@LA)`` template, the table's book name) and ``opju_marginal`` (the
    ``*.otpu`` names) recognise a page by internal names only the flat scrape lists; the framed
    notes replace that scrape in ``annotations`` (F-297), so those folds read both (F-299).
    """
    return [*(layer.get("annotations") or []), *(layer.get("_flat_text") or [])]

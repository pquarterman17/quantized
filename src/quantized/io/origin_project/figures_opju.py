"""Extract figure definitions from ``.opju`` (CPYUA) graph windows (items 14+33).

CPYUA stores a graph *layer*'s axis descriptor as a self-contained record, found
by scanning for the 4-byte marker ``03 00 00 1f`` (validated: it opens every
axis record in every graph tested — controlled specimens *and* real corpus
files, across both CPYUA builds seen, ``4.3380`` and ``4.3811``). Two record
forms exist, both decoded here:

**Specimen form** (default-dialog graphs, the item-14 shape): after the marker
come the X-axis ``(from, to)`` values, a step field, a fixed 8-byte marker
``81 04 06 00 00 01 c3 66`` whose *next byte* is a **combined axis-scale flag**
(``0x03`` X-lin+Y-lin / ``0x04`` X-log+Y-lin / ``0x0d`` Y-log — pinned from
four controlled specimens toggling X, Y, and both; see ``opju_axis_scales`` and
``tools/origin_trial/generate_specimens*``). Y-scale is always exact from that
byte. X-scale is exact from the NEXT field (solved 2026-07-06): the "filler"
after the type byte is really ``7b 40`` + a 2-value X-scale field, ``01`` =
linear / ``08 01`` = log10 — the same encoding the real form carries before
its Y span (``opju_axis_real_form._real_x_log_flag``, pinned by the
fig_log/fig_xylog byte-diff); it is what encodes X when the combined byte
reads ``0x0d``, with the byte's ``0x03``/``0x04`` reading as fallback. Then Y
``(from, to)`` + step. Values are a 2-byte tag + 8-byte LE float64 literal, a
bare literal, or a 2-byte tag + 1-3 *significant* bytes (the double's
big-endian top-N bytes stored reversed); an exactly-zero ``from`` is elided
entirely. The tag itself was never cracked, so every admissible split of a
value span is tried and accepted **only** when exactly one split parses
plausibly and consumes the span exactly.

**Real-corpus form** (bound curves / non-default axis dialogs, the item-33
shape, solved 2026-07-04 against the 4-file ground-truth oracle — see
``docs/origin_re/opju_container.md``):

```
03 00 00 1f                       layer anchor
[optional flag token]             1-2 bytes, skipped (see below)
[X from] [X to] [X step]          value tokens; ``from`` elided when 0.0
8x <id> <plen> 00 <flag> 01 …     separator (layer geometry; plen VARIES
                                  and is only a search-window hint; 8x =
                                  81 or 80; <flag>: an admitted flag, see
                                  ``opju_axis_real_form._SEP_WIDE``)
[Y from] [Y to] [Y step]          value tokens (tagged/RLE only)
8x <id> <plen> 00 <flag> 01 …     end separator
```

Real-form value tokens add two encodings to the specimen set:

* **tagged compact**: ``8T nn <nn bytes>`` with tag byte in ``0x81..0x8f`` and
  ``nn`` = payload length — payload is the double's BE top-``nn`` reversed;
* **RLE-compressed literal**: a byte-run inside the 8 LE double bytes
  collapses to a ``c2``/``c3`` escape. **Count law (solved by constraint-fit
  across every instance in the corpus): ``c2`` = a run of exactly 5 repeated
  bytes, ``c3`` = exactly 6.** The byte *after* the repeated byte is a
  context/tag byte (values 01/02/03/0a observed for identical run structures —
  NOT a count; skipped), then literal suffix bytes complete the 8. Two
  alignments occur: lead form ``<lead> c2/c3 <rep> <ctx> <suffix…>`` (run
  covers double bytes 1..N) and run-first form ``c2/c3 <rep> <ctx> <suffix…>``
  (run covers bytes 0..N-1; e.g. 1.4 = ``c3 66 03 f6 3f``);
* **bare compact**: 1-3 significant bytes with *no* tag, directly after a flag
  token (e.g. ``f0 3f`` = 1.0).

The optional X flag token (``89 01``/``89 18``/``97 03``/``91 09`` = 2 bytes;
a bare ``91`` directly before a run-first RLE value = 1 byte; absent when the
record opens with a tagged value) is skipped via a deterministic length
rule; its semantics stay undecoded. Spans decode by exact-fill: X tries
``[from, to, step]`` then ``[to, step]`` (from elided) after the flag skip;
Y scans for its start (the separator payload length varies) using tagged/RLE
tokens first, with a flag-authenticated bare-literal retry for panel layers.
A span whose fills disagree is dropped, never guessed.

**Both axis-scale flags are exact in this form** (Y solved 2026-07-04, X
2026-07-06, both against the 4-file by-construction rf_* oracle plus the
real-corpus proof): see ``opju_axis_real_form.py``'s ``_real_y_log_flag`` /
``_real_x_log_flag`` for the byte-level trails. Both use the same two byte
values (``01 00``-family = linear, ``08 01`` = log10) as the independently-
discovered ``.opj`` Y flag (``figure_layers.py``'s ``_y_scale_flag``) — strong
cross-container corroboration. ``x_log``/``y_log`` use these flags when
present, decade heuristic only otherwise (e.g. the six Hc2 records whose X
field reads an unrecognized ``02``).

Validated end-to-end against Origin's own ground-truth export: all 6 specimen
layers (``fig_lin``/``fig_log``/``fig_pairs``) decode exactly via the specimen
form (plus the X-scale diff pair ``fig_linx``/``fig_logx`` and both-log
``fig_xylog`` that pinned the flags), and **all real-corpus anchors**
(RockingCurve 3+3, XAS 3, UnpolPlots 4+4, "Fixed Lambdas SI" 4+4 — the +N
are the ``03 00 00 5f`` panel-layer anchors of composite/panel windows,
incl. the real log-x ``Graph6``) decode with exact axis ranges and correct
lin/log via the real form. The real-corpus-form value tokens, span decoding,
and both scale flags live in ``opju_axis_real_form.py`` (split out to stay
under the 500-line god-module ceiling).

This module fills ``source_hint`` from the ``<BKNAME>...</BKNAME>`` OriginStorage
XML tag when one appears near the graph (an unambiguous, low-false-positive
signal, unlike blind name-scanning) and ``n_curves`` from the legend text's
``\\l(n)`` indices, mirroring ``figures.py`` exactly. The per-layer graph
*window name* (Origin's "Graph1" etc.) comes from the enclosing page header
for graph pages, or from the embedded graph header before it on a workbook
page (``opju_layer_pages``; ``""`` when neither applies). ``layer`` is
the anchor's 1-based ORDINAL within its graph page, counted over every anchor
whether or not its record decodes: an undecodable layer leaves a gap in the
numbering (fail closed) rather than renumbering the layers after it.

**Curve-to-dataset binding — REWORKED 2026-07-05 (the Hc2 per-graph pass;
supersedes item 35's counting decoders).** The curve token's value is the
plotted column's **global creation-order serial id** (a tagged u8/u16 LE
field, NOT an ordinal to count), resolved through the per-column id table
each workbook column's own windows-section record stores — see
``opju_figure_curves.py``'s module docstring for the full byte grammar,
the validation trail (36/36 file-level oracle pairs, 7/8 per-graph-exact on
the ``Hc2 data`` oracle's real graph pages, 0 wrong bindings anywhere), and
the documented negatives (``Graph5``'s tokenless duplicate-window curve
objects; the ``90 00 80 … 89`` style-boilerplate trap). Windows are scoped
by the ``0a``-framed **page span** (the same page headers ``tree_opju``
validated against live COM), which both kills the old cross-window
attribution leaks and recovers each figure's real window ``name``
(``"Graph1"`` …) for pages that own no column records (graph pages).
``x`` is the Y column's own stored X-partner id when present (e.g. Hc2's
``Derivative Y1`` pairs with ``Derivative X1``, not column A), else the
book's X-designated column, else ``"A"``.

The pre-rework counting decoders (``opju_curves.py`` /
``opju_curves_allcols.py``) remain as the fallback for byte streams whose
id table is empty (synthetic fixtures, template files): their counting
conventions equal the stored ids only for never-edited projects, which is
exactly what the synthetic corpus is. On a real edited project they alias
(measured: 12 of 14 bindings wrong on ``Hc2 data`` before this rework), so
the id table always wins when present.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from typing import Any

from quantized.io.origin_project.annotation_marks import _AUTO_TITLE
from quantized.io.origin_project.figure_geometry import opju_layer_frame
from quantized.io.origin_project.figure_layers import _log_heuristic
from quantized.io.origin_project.figure_text import _LEGEND_RE, _texts_in
from quantized.io.origin_project.legend_place import place_fields
from quantized.io.origin_project.opj_layer_hidden import opju_layer_hidden
from quantized.io.origin_project.opju_axis_real_form import (
    _TAG_SEARCH_SPAN,
    _Y_TRANSITION,
    _parse_real_record,
)
from quantized.io.origin_project.opju_axis_scales import axis_scales
from quantized.io.origin_project.opju_axis_specimen_form import (
    _parse_specimen_record,
    parse_hybrid_record,
)
from quantized.io.origin_project.opju_curve_window import row_range_field
from quantized.io.origin_project.opju_curves import (
    allocated_columns_from_bytes,
    book_columns_from_bytes,
    book_metadata_from_bytes,
    extract_curves,
)
from quantized.io.origin_project.opju_drawn_shapes import REFUSED_KEY, SHAPES_KEY, drawn_shapes
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages
from quantized.io.origin_project.opju_figure_text import routed_figure_text
from quantized.io.origin_project.opju_flat_noise import clean_flat_annotations
from quantized.io.origin_project.opju_layer_pages import LayerPages
from quantized.io.origin_project.opju_layer_record import (
    layer_flags,
    layer_record,
    layer_scale_types,
)
from quantized.io.origin_project.opju_layer_title import assign_layer_titles, layer_title
from quantized.io.origin_project.opju_legend_names import kept_legend_boxes
from quantized.io.origin_project.opju_legend_order import legend_order_field
from quantized.io.origin_project.opju_legend_presence import adopted_legend_pt
from quantized.io.origin_project.opju_map_plots import layer_map, map_ids
from quantized.io.origin_project.opju_offset_proof import strip_offset_proof
from quantized.io.origin_project.opju_packed_page import layer_title_fields
from quantized.io.origin_project.opju_page_notes import assign_page_notes
from quantized.io.origin_project.opju_page_record import assign_page_sizes, page_dims
from quantized.io.origin_project.opju_pair_look import keep_captions
from quantized.io.origin_project.opju_plot_numbers import number_plots
from quantized.io.origin_project.opju_scale_type import LOG_TYPES
from quantized.io.origin_project.opju_scale_wire import with_scale_types
from quantized.io.origin_project.opju_second_axis import second_axis_fields
from quantized.io.origin_project.opju_sheet_segments import sheet_map_with_segments
from quantized.io.origin_project.opju_special_points import note_special_points
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_records import layer_text_pt
from quantized.io.origin_project.opju_tick_divide import opju_tick_divide
from quantized.io.origin_project.opju_tick_labels import axis_flags
from quantized.io.origin_project.opju_tick_size import layer_tick_pt, with_tick_pt
from quantized.io.origin_project.opju_unread_layers import UnreadLayers
from quantized.io.origin_project.opju_unresolved_columns import extract_curves_noting_unresolved
from quantized.io.origin_project.progress import ImportProgress

__all__ = ["extract_figures_opju"]

_ANCHOR = bytes.fromhex("0300001f")
# Panel/composite multi-layer windows anchor their per-layer records with
# `1f | 0x40` instead (Fixed Lambdas SI Graph5/Graph6, RockingCurve and
# UnpolPlots Graph3 -- all GT-verified); same record grammar after the anchor.
_ANCHOR_PANEL = bytes.fromhex("0300005f")
_BKNAME_RE = re.compile(rb"<BKNAME>([^<]+)</BKNAME>")
_TEXT_WINDOW = 20_000  # bytes scanned per layer for legend/annotation/source-hint text
# _parse_real_record's return: (xf, xt, yf, yt, x_log, y_log, x_step, y_step).
_OptF = float | None
_OptB = bool | None
_RealRecord = tuple[float, float, float, float, _OptB, _OptB, _OptF, _OptF]
_MAX_FLAT_ANNOTATIONS = 64  # flat-scrape cap (routed text uncapped; XRD peak labels)


def _find_all(b: bytes, pat: bytes) -> list[int]:
    out = []
    i = b.find(pat)
    while i >= 0:
        out.append(i)
        i = b.find(pat, i + 1)
    return out


def _source_hint(b: bytes, anchor: int) -> str:
    m = _BKNAME_RE.search(b, anchor, min(len(b), anchor + _TEXT_WINDOW))
    return m.group(1).decode("latin1", errors="replace") if m else ""


def _scale_byte(b: bytes, p: int, end: int) -> int | None:
    """The combined axis-scale byte after ``_Y_TRANSITION`` near anchor ``p``.

    Returns ``None`` when the marker is absent (every real-corpus figure
    anchor, whose scale is heuristic-only) so those layers stay untouched.
    """
    yt = b.find(_Y_TRANSITION, p, min(end, p + _TAG_SEARCH_SPAN))
    if yt < 0 or yt + len(_Y_TRANSITION) >= len(b):
        return None
    return b[yt + len(_Y_TRANSITION)]


def _tick_divide(b: bytes, anchor: int, end: int, graph: bool) -> dict[str, Any]:
    """``{"tick_label_divide": ...}`` for a graph-page layer that sets one."""
    return {"tick_label_divide": d} if graph and (d := opju_tick_divide(b, anchor, end)) else {}


def _text_pt(b: bytes, p: int, end: int, win_end: int) -> dict[str, Any]:
    """``layer_text_pt`` plus the size of a ``Text`` object adopted as the legend (F-640)."""
    pt = layer_text_pt(b, p, end)
    extra = adopted_legend_pt(b, p, end)
    out = {"text_pt": {**extra, **pt.get("text_pt", {})}} if extra else pt
    # the tick size (F-871), the axes whose numbers Origin hides (F-883) and the tick marks (F-1067)
    return {**with_tick_pt(out, layer_tick_pt(b, p, win_end)), **axis_flags(b, p, win_end)}


def extract_figures_opju(
    b: bytes, row_windows: bool = False, progress: ImportProgress | None = None
) -> list[dict[str, Any]]:
    """Every decodable graph layer in a CPYUA project as a plot-state snapshot.

    ``row_windows`` (the import's) keeps curves one ``row_range`` serves (``opju_curve_window``);
    ``progress`` hears each layer as it starts (``progress.py``).

    Same shape as ``figures.extract_figures`` (the ``.opj`` reader): each dict has ``name``,
    ``layer``, ``x_from``, ``x_to``, ``x_log``, ``y_from``, ``y_to``, ``y_log``, ``source_hint``,
    ``n_curves``, ``annotations``, and ``curves`` (a list of ``{"book", "x", "y"}`` column bindings,
    possibly empty — decoded via the global column-id table, see ``opju_figure_curves.py`` and the
    module docstring's "Curve-to-dataset binding" section). ``name`` is the figure's own window name
    (``"Graph1"`` …) when its anchor falls inside a graph *page* span and the file carries an id
    table; ``layer`` is then the 1-based anchor index within that page. An anchor inside a workbook
    page takes the name of the embedded graph header before it (fit-report / sparkline graphs,
    ``opju_embedded_graphs``) and its ordinal after it; an id-table-less stream names its
    ``_cart_object`` pages the same way (``opju_layer_pages``). Anything else keeps ``name ==
    ""``/``layer == 1``. A multi-layer graph window (e.g. a double-Y or free-panel layout) yields
    one dict per layer rather than nesting them, since the shipped payload shape is flat. Composite
    windows that *reference* an already-encoded layer share its single anchor (see the module
    docstring).

    ``x_title``/``y_title``/``y2_title``/``legend_labels``/``annotations`` are routed per named
    graph-child object (``YL``/``XB``/``YR``/``Legend``/ ``Text*`` — the same object names and
    bucket table as ``.opj``) via CPYUA's own name-header + framed-text grammar, solved 2026-07-05:
    see ``opju_figure_text.py``'s module docstring for the byte-level framing and the hc2convert.opj
    cross-container validation. Windows with no framed text objects at all (legacy/synthetic
    streams) degrade to the historical flat-scrape ``annotations`` with empty titles/legend.
    """
    figures: list[dict[str, Any]] = []
    hidden: set[int] = set()  # figure positions of the layers Origin hides (F-1526)
    unread = UnreadLayers()  # F-1669
    pages = opju_pages(b)
    table = column_id_table(b, pages)
    maps = map_ids(b, pages)  # matrix / Z column ids (opju_map_plots)
    legacy = not table.ids and not maps.matrix  # no id table: counting fallback
    if legacy:
        book_columns = book_columns_from_bytes(b)
        books_meta = book_metadata_from_bytes(b, book_columns)
        book_counts_all = allocated_columns_from_bytes(b)
    off_sheet, gates = ({}, None) if legacy else sheet_map_with_segments(b, table)
    # page attribution, layer ordinals and coincidental-anchor removal
    # (opju_layer_pages: graph pages, id-table-less cart pages, embedded graphs)
    lp = LayerPages(b, pages, table.book_pages, maps.pages, legacy)
    page_starts = lp.starts
    kept, dropped = lp.kept_anchors(sorted(_find_all(b, _ANCHOR) + _find_all(b, _ANCHOR_PANEL)))
    # Dropped anchors still mark where the layer's TEXT ends: what follows one
    # is a different block (measured: Figure 6 Graph3 layer 9 -- an id table,
    # then a 640 KB embedded CorelDRAW zip), whose bytes the flat scrape reads
    # as junk "annotations". Curves/frame/axis scan the full window to the next
    # real anchor; the text scan stops here, exactly where it did before.
    for idx, (anchor, page_idx) in enumerate(kept):
        if progress:
            progress(idx / len(kept), f"Reading figures {idx + 1} of {len(kept)}")
        p = anchor + len(_ANCHOR)
        next_anchor = kept[idx + 1][0] if idx + 1 < len(kept) else len(b)
        # Scope the window by the containing page span (see opju_figure_curves):
        # an anchor's curves/axis record never extend past its own page.
        page_end = lp.end_of(page_idx) if page_idx >= 0 else len(b)
        window_end = min(next_anchor, page_end)
        # name / layer: counted BEFORE any decode attempt (opju_layer_pages)
        is_graph_page = lp.is_graph_page(page_idx)
        name, layer = lp.name_layer(anchor, page_idx)
        # Layer frame quad (12 00 20 22 marker; figure_geometry) -- with
        # the page size this places every panel of a multi-panel page.
        size = page_dims(b, page_starts[page_idx]) if is_graph_page else None
        frame = opju_layer_frame(b, anchor, window_end, size)
        spec = _parse_specimen_record(b, p)
        type_byte: int | None
        real_y_log: bool | None = None
        x_flag: bool | None
        x_step: float | None = None
        y_step: float | None = None
        real: _RealRecord | None = None
        if spec is None:
            # fixed .opj offsets first (opju_layer_record) -- never on a book
            # page: its embedded graphs' curve X is not proven (sparkline-like)
            fixed = layer_record(b, anchor, drawn=True) if is_graph_page or legacy else None
            real = fixed or _parse_real_record(b, p, window_end)
            if real is None:  # no form parsed: the hybrid (specimen skeleton +
                # real-form tokens, §13.2 #13), so it never changes a decode
                spec = parse_hybrid_record(b, p)
        if spec is not None:
            x_from, x_to, y_from, y_to, type_byte, x_flag = spec
        else:
            if real is None:  # undecodable record: skip, never guess
                if is_graph_page:
                    unread.skip(b, anchor, page_idx, layer)
                continue
            x_from, x_to, y_from, y_to, x_flag, real_y_log, x_step, y_step = real
            # the full specimen record may not parse (e.g. an X-log record's
            # varying filler) yet still carry the scale marker — read it directly
            type_byte = _scale_byte(b, p, window_end)
        if type_byte is None:  # real-corpus form: no marker, heuristic for X
            x_log = _log_heuristic(x_from, x_to)
            y_log = _log_heuristic(y_from, y_to)
        else:
            x_log, y_log = axis_scales(type_byte, x_from, x_to, y_from, y_to)
        if x_flag is not None:
            # the exact X-scale flag (both forms carry it right before the Y
            # span, see _real_x_log_flag) wins over type byte and heuristic.
            x_log = x_flag
        if real_y_log is not None:
            # the real-form Y-scale flag (_real_y_log_flag) is exact and
            # always wins: type_byte's 0x03/0x04 pair only ever isolates X in
            # this form (see the module docstring), so it must never override
            # a real Y reading with a stale/heuristic one.
            y_log = real_y_log
        text_end = min(window_end, anchor + _TEXT_WINDOW)
        k = bisect_right(dropped, anchor)
        if k < len(dropped):
            text_end = min(text_end, dropped[k])
        texts = _texts_in(b[anchor:text_end])
        titles = clean_flat_annotations(
            [t for t in texts if not _AUTO_TITLE.match(t) and "\\l(" not in t]
        )
        legend_ns = [int(n) for t in texts for n in _LEGEND_RE.findall(t)]
        # Origin's scale type (F-807): a typed axis never reads the decade heuristic
        types = layer_scale_types(b, anchor) if is_graph_page or legacy else {}
        x_log = types.get("x") in LOG_TYPES if "x" in types else x_log
        y_log = types.get("y") in LOG_TYPES if "y" in types else y_log
        fl = layer_flags(b, anchor)  # exchanged axes / 100 % stack, when the record proves them
        axes = (x_from, x_to, y_from, y_to)
        geometry = (axes, x_log, y_log, frame, fl.get("axes_exchanged", False))
        routed = routed_figure_text(
            b, anchor, text_end, (x_from, x_to, y_from, y_to), x_log, y_log, geometry, size
        )
        # legend / Text objects in the 2026b frames the routed scan does not know (F-290)
        routed = with_framed_text(routed, b, anchor, text_end, titles, layer, geometry, size)
        shapes, shapes_refused = drawn_shapes(b, anchor, window_end, geometry, size)  # F-410
        omitted: list[tuple[int, dict[str, str]]] = []  # (plot index, note): sheet unproven
        win: list[tuple[int, int]] = []  # the layer's one row window (F-480)
        plots: list[tuple[str, str, str]] = []  # every plot of the layer, a repeat too
        if legacy:
            curves = extract_curves(
                b, anchor, window_end, book_columns, books_meta, book_counts_all
            )
        else:
            curves = extract_curves_noting_unresolved(
                b, anchor, window_end, table, off_sheet, omitted, gates,
                win if row_windows else None, page=name, plots=plots,
                x_range=None if fl.get("x_scale_type") else (x_from, x_to, x_log),
            )
        # captions go by Origin's plot number (F-1561, opju_plot_numbers)
        num = number_plots(plots, omitted, routed.legend_labels if routed else [], curves)
        keep_captions(omitted, num.by_curve)  # F-1236
        gone = num.gone
        dropped_notes = [*(n for _, n in omitted), *num.notes]
        figures.append(
            {
                "name": name,
                "layer": layer,
                "x_from": x_from,
                "x_to": x_to,
                "x_log": x_log,
                "y_from": y_from,
                "y_to": y_to,
                "y_log": y_log,
                **(fl if is_graph_page or legacy else {}),
                # tick labels drawn as value / factor, per side (opju_tick_divide)
                **_tick_divide(b, anchor, window_end, is_graph_page or legacy),
                "source_hint": _source_hint(b, anchor),
                "n_curves": max(legend_ns) if legend_ns else 0,
                # Routed per named text object when the window carries CPYUA's
                # framed text grammar (opju_figure_text); flat-scrape degrade
                # (the historical behavior) otherwise.
                "annotations": routed.annotations if routed else titles[:_MAX_FLAT_ANNOTATIONS],
                # the flat scrape the folds read as signals (opju_pareto, opju_marginal); dropped
                # by import_manifest once they ran, never drawn
                "_flat_text": titles[:_MAX_FLAT_ANNOTATIONS],
                # Positioned floating text (box top-left, data coords) — only
                # objects whose fixed-distance position field decoded (see
                # annotation_marks.py); the rest stay text-only above.
                "annotation_marks": routed.annotation_marks if routed else [],
                "_page_cands": routed.page_notes if routed else (),  # opju_page_notes, popped there
                # axis titles: a routed title wins over the 2026b frame (F-210); a proven-hidden
                # axis has none and says so (F-330)
                **layer_title_fields(
                    b,
                    anchor,
                    text_end,
                    (routed.x_title, routed.y_title, routed.y2_title) if routed else None,
                    name,
                    is_graph_page and not legacy,
                ),
                **({SHAPES_KEY: shapes} if shapes else {}),
                **({REFUSED_KEY: shapes_refused} if shapes_refused else {}),
                "legend_labels": num.labels,  # one caption per KEPT curve
                **num.fields,
                # the legend boxes told apart, where they can be (F-750); absent: one merged legend
                **(
                    {"legend_boxes": kb}
                    if routed
                    and (kb := kept_legend_boxes(routed.legend_boxes, gone))
                    else {}
                ),
                **legend_order_field(
                    routed.legend_order if routed else (), gone
                ),
                # a Legend object that is only a text note: no sample legend (F-1370)
                **(
                    {"show_legend": False}
                    if routed and (routed.legend_note or routed.legend_off_page)
                    else {}
                ),
                # Legend TITLE (Legend object's own header line, "" = none).
                "legend_title": routed.legend_title if routed else "",
                # Legend box top-left in data coords, or None (never guessed).
                "legend_pos": routed.legend_pos if routed else None,
                **(place_fields(routed) if routed else {}),
                **_text_pt(b, p, text_end, window_end),
                **(layer_title(b, anchor, text_end, frame) if is_graph_page else {}),
                # Panel geometry (page units); page size resolves after the
                # loop once every frame of the page is known.
                "frame": (
                    dict(zip(("left", "top", "right", "bottom"), frame, strict=True))
                    if frame is not None
                    else None
                ),
                # Major tick increments (the span's own step values, 13.2 #8);
                # None when the record form doesn't carry/agree on them.
                "x_step": x_step,
                "y_step": y_step,
                "_page_idx": page_idx,
                "_graph_page": is_graph_page,
                "curves": curves,  # + a heatmap / contour / ternary plot (opju_map_plots):
                **layer_map(
                    b,
                    anchor,
                    window_end,
                    maps,
                    off_sheet,
                    pages[page_idx] if is_graph_page and not legacy else None,
                ),
                **({"curve_sheet_omitted": dropped_notes} if dropped_notes else {}),
                **second_axis_fields(b, anchor, window_end, curves),  # F-1600
                **row_range_field(win),
                **note_special_points(b, anchor, window_end, num.numbers, omitted, curves),
            }
        )
        with_scale_types(figures[-1], types)
        if is_graph_page and opju_layer_hidden(b, anchor):
            hidden.add(len(figures) - 1)
    # Resolve each page's size (opju_page_record), then strip the internal page-index key.
    unread.note(figures)
    assign_page_sizes(figures, b, page_starts)
    assign_layer_titles(figures, hidden)  # F-1610
    assign_page_notes(figures, hidden)
    # a hidden layer draws nothing; dropped last, so the others keep their number and place
    figures = [f for i, f in enumerate(figures) if i not in hidden]
    return figures if row_windows else strip_offset_proof(figures)

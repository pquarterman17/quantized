"""Layer-level decoding for ``.opj`` graph windows: the layer-continuation
block detector and the per-layer plot-state builder, split verbatim out of
``figures.py`` (2026-07-11, MAIN #8h — the 500-line guard, no logic
changes). ``figures.py`` keeps the window walk (``extract_figures``) and
the byte-level module docstring these helpers were isolated and validated
against; this module holds the layer-scoped pieces it calls per layer:

- ``_axis`` / ``_log_heuristic`` / ``_y_scale_flag`` — the axis-range
  float64 triples and the exact Y lin/log flag at payload offset 98/99,
  with the decade heuristic as the only fallback.
- ``_is_layer_block`` / ``_LAYER_HEAD_BYTES`` — the layer-continuation
  block detector (head byte 0x1f ordinary / 0x17 stacked-panel / 0x5f
  merge-graph; see the comment at ``_LAYER_HEAD_BYTES``).
- ``_build_layer`` — one layer's full plot-state dict: axis ranges/steps,
  curve count, named-object text-bucket routing, positioned annotation
  marks, region shades, legend labels/position, per-layer curve bindings.

See ``figures.py``'s module docstring for the full byte-level trail and
corpus validation.
"""

from __future__ import annotations

import math
import struct
from typing import Any

from quantized.io.origin_project.annotation_marks import (
    _AUTO_TITLE,
    _clean_annotations,
    build_mark,
    frac_to_data,
    opj_object_anchor,
    opj_object_box,
    opj_object_fractions,
    opj_text_rotation,
    opj_turned_note_centre,
    page_point_fractions,
    without_property_entries,
)
from quantized.io.origin_project.element_scale import opj_element_scale
from quantized.io.origin_project.figure_geometry import opj_layer_frame
from quantized.io.origin_project.figure_text import (
    _LEGEND_RE,
    _first_title,
    _object_bucket,
    _object_text,
    _parse_legend_labels,
    _texts_in,
)
from quantized.io.origin_project.opj_curves import extract_curves
from quantized.io.origin_project.opj_object_header import is_object_header_size
from quantized.io.origin_project.opj_shapes import SHAPE_TYPE, build_region_shade
from quantized.io.origin_project.opj_tick_divide import opj_tick_divide
from quantized.io.origin_project.opj_tick_labels import opj_hidden_label_axes
from quantized.io.origin_project.opj_tick_marks import opj_axis_look
from quantized.io.origin_project.opj_title_hidden import TitleVisibility
from quantized.io.origin_project.opju_scale_type import LOG_TYPES, layer_scale_types_of
from quantized.io.origin_project.origin_richtext import display_richtext
from quantized.io.origin_project.windows import _cstring

__all__ = [
    "_LAYER_HEAD_BYTES",
    "_axis",
    "_build_layer",
    "_is_layer_block",
    "_log_heuristic",
    "_y_scale_flag",
]

# Fixed payload offset of a 133-byte object header's own ASCII name (see
# module docstring). 24 bytes is ample for every name observed corpus-wide
# (the longest, "__FRAMESRCDATAINFOS", is 19 chars).
_OBJ_NAME_OFFSET = 70
_QUARTER_TURN = 900  # a text object's turn, in tenths of a degree (`opj_text_rotation`)
_TEXT_BUCKETS = frozenset({"x_title", "y_title", "y2_title", "legend"})
_OBJ_NAME_LIMIT = 24

# A text object with an attached LabTalk script (an Origin "Programming
# Control" button): header payload byte 57 is non-zero, and the object owns a
# FOURTH block after header/format/text that holds the script itself (an
# empty or 1-byte NUL block on every other object). Origin's own exports never
# draw these (docs/origin_re/opj_figures.md, "Script (button) objects").
_OBJ_SCRIPT_FLAG_OFFSET = 57
# The only flag value seen (every corpus script object reads 1). The byte is
# not yet named by COM (it may be the script's "Run After" mode, where other
# modes belong to labels Origin does draw), so any other non-zero value keeps
# the object drawn rather than hiding a real annotation on an unproven value.
_OBJ_SCRIPT_FLAG_BUTTON = 1


def _free_text_legend_mark(
    lines: list[str],
    fracs: tuple[float, float] | None,
    ranges: tuple[float, float, float, float],
    logs: tuple[bool, bool],
) -> dict[str, Any] | None:
    """The text of a Legend object that holds no ``\\l(n)`` swatch entry, as a positioned note.

    Origin lets a user type any text into a legend (XRD3 ``Graph4``: "PDF#77-1374 TiNb2O7" and
    "s-TNO-1100-12h", XRD1's sample names). With no swatch it names no curve, so the legend-label
    reader drops it and the page lost the words Origin draws (F-1061). Position: the legend box's
    top-left, the corner every note uses."""
    if not lines or any("\\l(" in t for t in lines):
        return None
    return build_mark(fracs, lines, *ranges, *logs)


def _is_script_object(blocks: list[tuple[int, bytes]], k: int, end: int) -> bool:
    """The 133-byte object header at ``blocks[k]`` is a script (button) object:
    its script flag is set AND its script block holds text. Both are required:
    every corpus instance has both or neither, and a caption is withheld only
    when the script itself is there to show what the object is."""
    payload = blocks[k][1]
    if len(payload) <= _OBJ_SCRIPT_FLAG_OFFSET:
        return False
    if payload[_OBJ_SCRIPT_FLAG_OFFSET] != _OBJ_SCRIPT_FLAG_BUTTON:
        return False
    if k + 3 >= end:
        return False
    size, script = blocks[k + 3]
    return not is_object_header_size(size) and bool(script.strip(b"\x00 \t\r\n"))

# Y-axis scale flag: 2 bytes at the layer-continuation payload's offset 98/99
# (see the module docstring). Any other value falls back to the heuristic.
_Y_SCALE_FLAG_OFFSET = 98
_Y_LIN_FLAG = bytes([0x01, 0x00])
_Y_LOG_FLAG = bytes([0x08, 0x01])


def _axis(p: bytes, base: int) -> tuple[float, float]:
    lo, hi = struct.unpack_from("<d", p, base)[0], struct.unpack_from("<d", p, base + 8)[0]
    return float(lo), float(hi)


def _log_heuristic(lo: float, hi: float) -> bool:
    return lo > 0 and hi > 0 and hi / lo >= 1000.0


def _y_scale_flag(payload: bytes) -> bool | None:
    """Exact Y lin/log flag from the layer-continuation payload, or ``None``
    when the block is too short or the byte pair is unrecognized (caller
    falls back to ``_log_heuristic``) -- see the module docstring."""
    if len(payload) < _Y_SCALE_FLAG_OFFSET + 2:
        return None
    flag = payload[_Y_SCALE_FLAG_OFFSET : _Y_SCALE_FLAG_OFFSET + 2]
    if flag == _Y_LIN_FLAG:
        return False
    if flag == _Y_LOG_FLAG:
        return True
    return None


# A layer-continuation block's 3rd payload byte -- normally 0x1f (every
# window's first layer, and every subsequent OVERLAID layer, e.g. a
# double-Y graph's 2nd layer: validated on Moke's Graph7 AND on
# SLD_DoubleY.otp's two-layer double-Y template, both 0x1f/0x1f). A second,
# rarer value, 0x1f - 0x08 = 0x17, appears ONLY as a subsequent STACKED/
# TILED-PANEL layer (Origin's "N Panels" layout, a structurally different
# multi-layer mechanism from double-Y overlay) -- isolated on Moke's Graph4
# (layers 0x1f then 0x17, second layer's axis range (400.0, 1500.0) matches
# the oracle's 2nd-layer Y range exactly) and its composite copy inside
# Graph10. Corpus-wide grep (Moke/XRD/SuperlatticeFits/PNR/hc2convert/XMCD/
# MnN_Diffusion_PNR) finds 0x17 nowhere else at all -- and never outside a
# graph window's own span -- so accepting it is not a guess, it is confirmed
# structural evidence, not (yet) a generalized "any byte works" heuristic:
# only these two exact values are recognized; anything else falls through
# and is not treated as a layer boundary.
#
# A THIRD value, 0x1f | 0x40 = 0x5f, marks every layer of an Origin "Merge
# Graph Windows" result (decode-plan item 40, isolated 2026-07-09 on
# PNR.opj's ``Graph30``-``Graph33``/``PNRDWMerge``/``PNRmerge_Jan16`` --
# these 6 graph windows were previously invisible to `extract_figures`
# entirely, since their FIRST post-header block already reads 0x5f, so the
# window-vs-worksheet gate in `extract_figures` rejected them outright).
# Every merged window's 0x5f blocks decode with the SAME fixed-offset axis
# record `_build_layer` already reads (x/y from-to-step, the y-scale flag,
# the source_hint cstring) -- confirmed by cross-checking the independent
# `extract_curves` anchor scan over each window's span, which resolves real
# curves against real, currently-imported books (e.g. `PNRDWMerge`'s 48
# curves all bind to `DW*` books; `Graph31`'s 18 curves all bind to
# `Book35`/`Book36`/`Book37`) -- not synthetic axis-shaped garbage. A merge
# window's own layer count (2-9 in this corpus) is the total layer count
# across every graph merged into it, exactly the existing multi-layer/
# multi-panel model already built for genuine double-Y and stacked-panel
# windows (`_build_layer` is agnostic to *why* a layer boundary exists).
_LAYER_HEAD_BYTES = (0x1F, 0x17, 0x5F)


def _is_layer_block(payload: bytes) -> bool:
    """A layer-continuation block: head ``00 00 <0x1f|0x17|0x5f> 00``, ≥90 B
    (the axis-range triples' fixed offsets need at least that much). Graph
    windows repeat this block once per layer (see module docstring); this
    same detector both identifies a window header as a *graph* header
    (checked against the block right after it -- the first layer, 0x1f for
    an ordinary graph or 0x5f for every layer of a merged one) and finds
    every subsequent layer boundary inside one (0x1f, the rarer 0x17, or
    0x5f -- see ``_LAYER_HEAD_BYTES``)."""
    return (
        len(payload) >= 90
        and payload[0] == 0
        and payload[1] == 0
        and payload[2] in _LAYER_HEAD_BYTES
        and payload[3] == 0
    )


def _build_layer(
    blocks: list[tuple[int, bytes]],
    id_map: dict[int, tuple[str, str]],
    x_columns: dict[str, str],
    col_order: dict[str, list[tuple[str, int]]] | None,
    name: str,
    layer_no: int,
    start: int,
    end: int,
    page: tuple[int, int] | None = None,
) -> dict[str, Any]:
    """One layer's plot-state dict: axis ranges from its own
    layer-continuation block (``blocks[start]``); curves/curve-count/
    annotations/titles/legend scoped to the half-open ``blocks[start:end)``
    -- exactly this layer's own content, since layer records, curve anchors,
    and graph-child objects are sequential within a window span (module
    docstring; validated against Moke's Graph4/Graph7/Graph10).

    Text routing (2026-07-05): walks the block span tracking which named
    object is "current" (``_object_bucket``) and files each block's
    recovered text into that bucket -- ``x_title``/``y_title``/``y2_title``
    (single string), ``legend`` (raw ``\\l(n)`` lines, parsed after the loop),
    or ``annotations`` (floating text, cleaned of internal-storage noise).
    The bucket starts as ``"annotations"`` (so text preceding the first
    header, or an entire layer with no resolvable header at all, degrades to
    the pre-2026-07-05 flat scrape rather than losing text). A curve header
    (``payload[2] == 0x07``) only increments ``n_curves``, exactly as
    before -- it does NOT change the current bucket, since a real curve's
    own style/DataPlot body never produces recognizable text anyway (every
    instance checked corpus-wide already scans to ``[]``) and a curve
    template can legitimately sit *between* two objects that share one
    bucket (e.g. a layer's fixed 2-curve template between ``Legend`` and a
    later ``Text`` annotation). Any OTHER named or unresolved header does
    switch the bucket, including to ``"ignore"`` for uninteresting objects.
    """
    layer_payload = blocks[start][1]
    x_from, x_to = _axis(layer_payload, 15)
    y_from, y_to = _axis(layer_payload, 58)
    # The triples' third double IS the major tick increment (88/88 exact vs
    # the axis_ticks COM oracle, 2026-07-06 -- 13.2 #8).
    x_step = float(struct.unpack_from("<d", layer_payload, 31)[0])
    y_step = float(struct.unpack_from("<d", layer_payload, 74)[0])
    hint = _cstring(layer_payload, 208, 24) or ""
    y_log = _y_scale_flag(layer_payload)
    # Final scale flags, needed up-front: positions (annotation marks, the
    # legend box) interpolate in log10 space on log axes (annotation_marks).
    x_log = _log_heuristic(x_from, x_to)  # no isolated X flag found in .opj
    y_log_final = y_log if y_log is not None else _log_heuristic(y_from, y_to)
    # Origin's scale type (F-807; the `.opj` bytes proven on 605 oracle layers, F-831): a typed axis
    # never reads the decade heuristic. `extract_figures` applies the wire fields last.
    types = layer_scale_types_of(layer_payload)
    x_log = types["x"] in LOG_TYPES if "x" in types else x_log
    y_log_final = types["y"] in LOG_TYPES if "y" in types else y_log_final
    frame = opj_layer_frame(layer_payload, page)
    n_curves = 0
    all_texts: list[str] = []  # every recognized text run -- feeds legend_ns/n_curves as before
    bucket_texts: dict[str, list[str]] = {
        "x_title": [],
        "y_title": [],
        "y2_title": [],
        "legend": [],
        "annotations": [],
    }
    bucket = "annotations"  # default until a named header switches it (see docstring)
    # Positioned annotation marks: one per Text*/Line* OBJECT, its fraction
    # pair read from the header payload (annotation_marks.py) and its lines
    # grouped until the next named header — multi-line text stays ONE mark.
    marks: list[dict[str, Any]] = []
    mark_fracs: tuple[float, float] | None = None
    mark_lines: list[str] = []
    mark_active = False  # only text owned by a named Text*/Line* header groups
    # The Legend object's own header carries the SAME position fields
    # every text object does (§13.2 #3, 2026-07-06) — box top-left.
    legend_fracs: tuple[float, float] | None = None
    legend_box: tuple[int, int, int, int] | None = None  # its page box (legend_place)
    # The Legend object's own text, read exactly (the block is `<text>\0`): kept apart from the
    # heuristic legend bucket, because a legend with no `\l(n)` swatch entry IS a text label.
    legend_exact: list[str] = []
    # Region-shape objects (Rect* bands, item 41 — see opj_shapes.py).
    shades: list[dict[str, Any]] = []
    visibility = TitleVisibility()  # which axis-title objects Origin hides (opj_title_hidden)
    script_objects = 0  # LabTalk button objects, never drawn (_is_script_object)
    tick_divide: dict[str, float] = {}  # axis side -> tick-label factor (opj_tick_divide)

    mark_geom: dict[str, Any] | None = None  # page anchor + box, for the window pass

    def _flush_mark() -> None:
        nonlocal mark_fracs, mark_geom
        mark = build_mark(
            mark_fracs, mark_lines, x_from, x_to, y_from, y_to, x_log, y_log_final
        )
        if mark is not None:
            if mark_geom is not None:
                mark["_geom"] = mark_geom  # popped by opj_page_marks.place_window_marks
                if mark_geom.get("centre"):
                    mark["anchor"], mark["rot"] = "cc", 90
            marks.append(mark)
        mark_fracs = None
        mark_geom = None
        mark_lines.clear()

    for k in range(start + 1, end):
        size, payload = blocks[k]
        if is_object_header_size(size) and len(payload) > 2 and payload[2] == 0x07:
            n_curves += 1
            # A curve anchor ends the text object before it: the records after it are the curve's,
            # never more lines of a note ("brea" joined "Intensity (a.u.)", EMISSION, F-1061).
            # `bucket` stays: a text block straight after a curve record still files there.
            _flush_mark()
            mark_active = False
            continue
        if is_object_header_size(size) and len(payload) > 2 and payload[2] == SHAPE_TYPE:
            # A closed-shape graphic object (Rect* region band, item 41):
            # its geometry + fill live in the body block right after the
            # header — decoded via opj_shapes; its header still ends any
            # open annotation grouping exactly like other named headers.
            bucket = "ignore"
            _flush_mark()
            mark_active = False
            body = blocks[k + 1][1] if k + 1 < end else b""
            shade = build_region_shade(body, x_from, x_to, y_from, y_to, x_log, y_log_final)
            if shade is not None:
                shades.append(shade)
            continue
        if is_object_header_size(size) and len(payload) > 2:
            obj_name = _cstring(payload, _OBJ_NAME_OFFSET, _OBJ_NAME_LIMIT)
            if divide := opj_tick_divide(obj_name, blocks, k, end):
                tick_divide[divide[0]] = divide[1]
            bucket = _object_bucket(obj_name)
            visibility.note(obj_name, payload)
            if bucket == "annotations" and _is_script_object(blocks, k, end):
                bucket = "ignore"  # neither its caption nor its script is drawn
                script_objects += 1
            _flush_mark()
            mark_active = bucket == "annotations"
            if mark_active:
                mark_fracs = opj_object_fractions(payload, frame, page)
                anchor = opj_object_anchor(payload, frame, page)
                turn = opj_text_rotation(blocks[k + 1][1]) if k + 1 < end else None
                centre = (
                    opj_turned_note_centre(payload, frame, page) if turn == _QUARTER_TURN else None
                )
                if centre is not None and frame is not None:
                    # An upward-reading note stands on its box's centre, turned a quarter (F-1063).
                    mark_fracs = page_point_fractions(centre[0], centre[1], frame)
                    mark_geom = {
                        "anchor": centre,
                        "box": opj_object_box(payload),
                        "rotation": turn,
                        "centre": True,
                    }
                elif turn == _QUARTER_TURN and size != 133:
                    mark_fracs = None  # a newer header whose box misses its anchor: no place proven
                elif anchor is not None:
                    mark_geom = {"anchor": anchor, "box": opj_object_box(payload), "rotation": turn}
            if bucket == "legend" and legend_fracs is None:
                legend_fracs = opj_object_fractions(payload, frame, page)
                legend_box = opj_object_box(payload)
            # Never text-scan the header block itself: its geometry floats can
            # contain printable accidents that would land in the just-set
            # bucket (hc2convert's Graph13-18 all surfaced a bogus y_title
            # "TEP]" from 4 printable bytes inside the YL header's own
            # position doubles). Real object text lives in the CONTENT block
            # that follows, never in the header.
            continue
        if size < 1200 and not _is_layer_block(payload):
            # A block OWNED by a Text/Line annotation header that is exactly
            # a NUL-terminated string is the object's verbatim text -- exact,
            # no noise heuristics (they drop 'X'/'*'/'Si' peak labels). Split
            # per line so the flat annotations bucket keeps the same per-line
            # shape both containers use (marks re-join with newline anyway).
            # A title or legend text with a byte above 0x7f is read exactly too: the printable-run
            # scan cuts it at that byte ("2 Theta (" for "2 Theta (degree sign)", F-1062).
            wide = bucket in _TEXT_BUCKETS and any(b > 0x7F for b in payload)
            exact = _object_text(payload) if mark_active or wide else None
            if exact is not None:
                found = [line for line in exact.split("\n") if line.strip()]
            else:
                found = without_property_entries(_texts_in(payload))
            all_texts.extend(found)
            if bucket.endswith("_title"):
                visibility.text(bucket, _object_text(payload))
            if bucket in bucket_texts:
                bucket_texts[bucket].extend(found)
            if mark_active:
                mark_lines.extend(found)
            elif bucket == "legend" and (plain := _object_text(payload)) is not None:
                legend_exact.extend(line for line in plain.split("\n") if line.strip())
    _flush_mark()
    ranges = (x_from, x_to, y_from, y_to)
    if label := _free_text_legend_mark(legend_exact, legend_fracs, ranges, (x_log, y_log_final)):
        marks.append(label)
    titles = [
        t for t in bucket_texts["annotations"] if not _AUTO_TITLE.match(t) and "\\l(" not in t
    ]
    legend_ns = [int(n) for t in all_texts for n in _LEGEND_RE.findall(t)]
    omitted: list[tuple[int, dict[str, str]]] = []  # error-bar plots (opj_curves)
    hidden_axes = visibility.hidden()

    def titled(axis: str) -> str:  # the text, else the automatic title's code (F-1528)
        return _first_title(bucket_texts[f"{axis}_title"]) or visibility.auto(axis)

    return {
        "name": name,
        "layer": layer_no,
        "x_from": x_from,
        "x_to": x_to,
        "x_log": x_log,
        "y_from": y_from,
        "y_to": y_to,
        "y_log": y_log_final,
        # The layer frame rect in page units (multi-panel layout, §13.2 #7);
        # None when the quad is missing/degenerate.
        "frame": (
            dict(zip(("left", "top", "right", "bottom"), frame, strict=True))
            if frame is not None
            else None
        ),
        # Major tick increments (the axis triples' step doubles, 13.2 #8).
        "x_step": x_step if math.isfinite(x_step) and x_step > 0 else None,
        "y_step": y_step if math.isfinite(y_step) and y_step > 0 else None,
        "source_hint": hint,
        "n_curves": max(legend_ns) if legend_ns else n_curves,
        "annotations": [
            t for t in map(display_richtext, _clean_annotations(titles)[:12]) if t.strip()
        ],
        # Positioned floating text (box top-left, data coords) — only objects
        # whose header fractions decoded; the rest stay text-only above.
        "annotation_marks": marks,
        **({"_scale_types": types} if types else {}),
        # Filled region-shape objects (Rect* bands) in data coords (item 41).
        "region_shades": shades,
        # A title object Origin hides reads no text and is said hidden (F-1065).
        "x_title": "" if "x" in hidden_axes else titled("x"),
        "y_title": "" if "y" in hidden_axes else titled("y"),
        "y2_title": "" if "y2" in hidden_axes else titled("y2"),
        **{f"{a}_title_hidden": True for a in sorted(hidden_axes)},
        **opj_hidden_label_axes(blocks, start, end),  # axes Origin draws no numbers on (F-1066)
        # tick marks not both out (F-1067), opposite side and minor count (F-1110), the sides Origin
        # draws when not all four (F-1527, F-1531)
        **opj_axis_look(blocks, start, end, layer_payload),
        **opj_element_scale(layer_payload, frame, page),  # drawn size of symbols and lines (F-1540)
        "legend_labels": _parse_legend_labels(bucket_texts["legend"]),
        # Legend TITLE: DELIBERATELY not emitted for `.opj` (decode #52). The
        # `.opj` legend bucket is filled by `_texts_in`'s HEURISTIC printable
        # scan, which admits non-swatch noise a title parse can't tell from a
        # real header — a corpus sweep surfaced two such false positives
        # (hc2convert.opj Graph33 `146="differentiate"` (a results-log record)
        # and XMCD.opj Graph17 `3vl:` (binary junk)), both alongside real
        # `\l(n)` entries. Precision is the invariant, so `.opj` ships "" (an
        # honest gap — Graph25 precedent). The `.opju` path emits `legend_title`
        # from its VALIDATED framed text runs (see opju_figure_text), where the
        # same sweep found zero false positives.
        "legend_title": "",
        # Raw legend lines for the WINDOW-level composite-legend pass
        # (`distribute_legend_layers` — dotted ``\\l(layer.plot)`` entries
        # belong to other layers' dicts); popped before figures ship.
        "_legend_raw": list(bucket_texts["legend"]),
        "_legend_box": legend_box,
        # Legend box top-left in data coords, or None (never guessed).
        "legend_pos": (
            dict(
                zip(
                    ("x", "y"),
                    frac_to_data(
                        *legend_fracs, x_from, x_to, y_from, y_to, x_log, y_log_final
                    ),
                    strict=True,
                )
            )
            if legend_fracs is not None
            else None
        ),
        # item 2: curves attributed positionally to THIS layer only.
        "curves": extract_curves(blocks, start, end, id_map, x_columns, col_order, omitted),
        # error-bar plots left out (opj_curves), and their plot indices: the
        # window pass drops their legend captions (figures.extract_figures)
        **({"curve_sheet_omitted": [n for _, n in omitted]} if omitted else {}),
        **({"_omitted_at": [i for i, _ in omitted]} if omitted else {}),
        # LabTalk button objects left undrawn, as Origin's exports leave them.
        **({"script_objects_not_drawn": script_objects} if script_objects else {}),
        # Tick labels drawn as value / factor, per axis side (opj_tick_divide).
        **({"tick_label_divide": tick_divide} if tick_divide else {}),
    }

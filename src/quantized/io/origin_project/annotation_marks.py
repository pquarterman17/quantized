"""Positioned free-text annotation marks for Origin figures (both containers).

Origin graphs carry floating text objects ("Field applied in-plane\\r\\nT =
1.3 K") whose text the figure decoders already recover into the flat
``annotations: list[str]`` field. This module adds the POSITION: each text
object stores its box's **top-left corner** as two little-endian float64
layer-fractions ``(frac_a, frac_b)``, converted to data coordinates with the
layer's own axis range::

    x1 = x_from + frac_a * (x_to - x_from)
    y1 = y_to   - frac_b * (y_to - y_from)      # y measured from the TOP

Validated against a live-COM oracle (``ground_truth/<stem>/annotations.json``,
the box corner Origin itself reports as ``x1``/``y1``): all 5 captured
instances (hc2convert.opj Graph1/2/3, Hc2 data.opju Graph1/2) reproduce to
~1e-9. The oracle graphs are all linear-scale; how Origin maps the fraction
on a LOG axis is unverified — the linear formula above is applied regardless
(it is the confirmed model; no log-axis oracle instance exists yet).

**Where the fractions live**

* ``.opj``: the text object's 133-byte header block (ASCII name at payload
  offset 70, see ``figures.py``) holds ``frac_a`` at payload offset **19**
  and ``frac_b`` at **27** — two consecutive LE doubles. Confirmed exact on
  every oracle instance and plausibility-scanned across ~2000 ``Text*``/
  ``Line*`` headers corpus-wide (all decode to sane layer fractions).
* ``.opju`` (CPYUA): the same two doubles at offsets 19 and 27 of the text object's UNPACKED
  header (``opju_text_records``, F-441); the packed bytes show them behind five different tags at
  different distances, which is why the fixed-distance read of 2026-07-05 missed most objects.

The oracle's ``attach`` mode is decoded for ``.opj`` (2026-11-20): attach 1 = PAGE fractions, header
byte 40 bit 0 (:func:`opj_page_attached`); ``.opju`` reads the same byte of the unpacked header.

Pure library: bytes in → dicts out. No fastapi/pydantic/routes imports.
"""

from __future__ import annotations

import math
import re
import struct
from typing import Any

from quantized.io.origin_project.opju_text_records import TextRecord
from quantized.io.origin_project.origin_richtext import clean_richtext

__all__ = [
    "build_mark",
    "frac_to_data",
    "opj_object_box",
    "opj_object_anchor",
    "opj_object_fractions",
    "opj_page_attached",
    "opj_text_rotation",
    "opj_text_fractions",
    "record_fractions",
    "page_point_fractions",
]

# ── shared annotation-text cleanup (moved here from figures.py so this module
# stays a leaf both containers' figure decoders can import) ──────────────────

_AUTO_TITLE = re.compile(r"^%\(\?[XY]\)")

# Internal Origin storage/style markers that leak into raw text scans — see
# figures.py's module docstring ("Axis-title / legend-label routing").
# ``SYSTEM`` and ``SRCINFO`` are matched as UPPERCASE whole words only (the
# internal tokens are always all-caps): the old case-insensitive substring
# match silently dropped legitimate annotations like "System pressure = 3
# bar" (2026-07-06 genericity audit #12). The remaining tokens are unusual
# enough that a case-insensitive substring can't hit real prose.
_INTERNAL_ANN_RE = re.compile(
    r"\bSYSTEM\b|\bSRCINFO\b"
    r"|(?i:STYLEHOLDER|OriginStorage|AxesDlgSettings|UseSameOptions)"
)
_SHEETREF_ANN_RE = re.compile(r"^Sheet\d+<?$")  # internal sheet source reference, not a title
# An entry of an object's property table (`146="Fitted Curve"`, `127="10385 {GUID} 0"`): only the
# numbers the corpus has, because a user can type `300="cooldown 2"` (F-1542).
_PROPERTY_ENTRY_RE = re.compile(r'^(?:127|146|156)="[^"]*"$')


def without_property_entries(lines: list[str]) -> list[str]:
    """``lines`` a printable-run SCAN found, without the entries of the property table it meets
    behind a text object; Origin draws none of them. Text read with an exact length has no such
    lines and never comes here: what stands in it, the user typed."""
    return [t for t in lines if not _PROPERTY_ENTRY_RE.match(t.strip())]


def _clean_annotations(titles: list[str]) -> list[str]:
    """Drop internal Origin storage/style markers and bare sheet references
    from recovered floating-text lines. Shared by BOTH containers' figure
    decoders (``figures.py`` re-exports it; ``figures_opju.py`` additionally
    truncates at its embedded PNG thumbnail first) and by ``build_mark``
    below, so the flat ``annotations`` list and the positioned marks can
    never disagree on what counts as user text."""
    out: list[str] = []
    for t in titles:
        s = t.strip()
        if not s or _INTERNAL_ANN_RE.search(s) or _SHEETREF_ANN_RE.match(s):
            continue
        out.append(s)
    return out


# ── position decode ──────────────────────────────────────────────────────────

# .opj object BOX: four u16 LE at header payload offsets 3-10 = the object's
# bounding box (x1, y1, x2, y2) in PAGE units, post-rotation (solved
# 2026-07-06 against the 111-instance annotations.json oracle: XRD's rotated
# peak labels store their pre-rotation anchor in the FRACTION pair, so a
# fraction-only model is off by a font-proportional vector — the page box is
# exact for every object kind). Mapped to data coordinates through the layer
# FRAME quad (figures.py, layer-block offsets 113-119, same page units).
_OPJ_BOX_OFFSET = 3

# .opj: fraction doubles inside the 133-byte object header payload — the
# object's pre-rotation ANCHOR. Kept as the fallback when the box/frame quad
# is missing or implausible (older 4.3227 layer blocks); exact for
# horizontal text, offset for rotated labels.
_OPJ_FRACA_OFFSET = 19
_OPJ_FRACB_OFFSET = 27
# .opj: attach mode, bit 0 = position stored as PAGE fractions (opj_page_attached).
_OPJ_ATTACH_OFFSET = 40

# .opju: the same two doubles sit at offsets 19 and 27 of the unpacked header (opju_text_records).

# Corpus-wide the fractions stay within ~[-0.2, 4] (text can sit outside the
# layer frame); a misread double is astronomically large or non-finite.
_FRAC_BOUND = 50.0


def _plausible(v: float) -> bool:
    return math.isfinite(v) and abs(v) <= _FRAC_BOUND


def _interp(frac: float, lo: float, hi: float, log: bool) -> float:
    """Axis-fraction -> data value, linear or log10-space.

    The log mapping was CONFIRMED 2026-07-06 against the legend-position COM
    oracle on two log-Y graphs (XRD Graph2: linear read 9.73e4 vs oracle
    7.291e4; log10 read 7.291e4 exact — same for Si-YIG-Py): on a log axis
    Origin stores the fraction of the DECADE span. Non-positive bounds can't
    be a real log axis — degrade to linear rather than crash."""
    if log and lo > 0 and hi > 0:
        return float(10 ** (math.log10(lo) + frac * (math.log10(hi) - math.log10(lo))))
    return lo + frac * (hi - lo)


def frac_to_data(
    frac_a: float,
    frac_b: float,
    x_from: float,
    x_to: float,
    y_from: float,
    y_to: float,
    x_log: bool = False,
    y_log: bool = False,
) -> tuple[float, float]:
    """The confirmed fraction→data model (module docstring): the box top-left
    corner in data coordinates. ``frac_b`` measures down from the axis TOP;
    log axes interpolate in log10 space (see ``_interp``)."""
    return (
        _interp(frac_a, x_from, x_to, x_log),
        _interp(frac_b, y_to, y_from, y_log),  # from the TOP: hi -> lo
    )


def opj_object_box(payload: bytes) -> tuple[int, int, int, int] | None:
    """The object's page-unit bounding box ``(x1, y1, x2, y2)`` from a
    ``.opj`` 133-byte object header, or ``None`` when the quad is not a
    plausible box (degenerate/reversed — dropped, never guessed)."""
    if len(payload) < _OPJ_BOX_OFFSET + 8:
        return None
    x1, y1, x2, y2 = struct.unpack_from("<4H", payload, _OPJ_BOX_OFFSET)
    if not (x1 < x2 and y1 < y2 and x2 - x1 < 60_000 and y2 - y1 < 60_000):
        return None
    return int(x1), int(y1), int(x2), int(y2)


def page_point_fractions(
    x: float, y: float, frame: tuple[int, int, int, int]
) -> tuple[float, float] | None:
    """A page-unit point as layer-frame fractions (x from left, y from the
    frame TOP — the same convention :func:`frac_to_data` takes), or ``None``
    on a degenerate frame."""
    fx1, fy1, fx2, fy2 = frame
    if fx2 <= fx1 or fy2 <= fy1:
        return None
    return (x - fx1) / (fx2 - fx1), (y - fy1) / (fy2 - fy1)


def opj_text_fractions(payload: bytes) -> tuple[float, float] | None:
    """``(frac_a, frac_b)`` from a ``.opj`` text object's 133-byte header
    payload, or ``None`` when the doubles are missing/implausible (the text
    then still ships in ``annotations``, just without a position)."""
    if len(payload) < _OPJ_FRACB_OFFSET + 8:
        return None
    frac_a = float(struct.unpack_from("<d", payload, _OPJ_FRACA_OFFSET)[0])
    frac_b = float(struct.unpack_from("<d", payload, _OPJ_FRACB_OFFSET)[0])
    if not (_plausible(frac_a) and _plausible(frac_b)):
        return None
    return frac_a, frac_b


def opj_page_attached(payload: bytes) -> bool:
    """The object's position is stored relative to the PAGE, not its layer.

    Header payload byte 40, bit 0 (solved 2026-11-20, lane M). Proof is the
    independent page box at offsets 3-10: across every ``Text*``/``Legend``
    object in a graph window of both corpora (771 with box, frame and page
    size), every object with the bit set whose fraction pair lands on its box
    lands there as PAGE fractions (``frac * page size``: 252 of 254; the two
    misses are LabTalk button objects, never drawn), and no object with the
    bit clear lands there as page fractions only (layer fit: 526 of 529).
    Moke Graph10's panel labels "(a)"/"(b)" and its lower legend are
    page-attached; read as layer fractions they landed mid-panel."""
    return len(payload) > _OPJ_ATTACH_OFFSET and bool(payload[_OPJ_ATTACH_OFFSET] & 1)


def opj_text_rotation(format_payload: bytes) -> int | None:
    """A text object's rotation in tenths of a degree: u16 LE at offset 2 of
    its 103-byte FORMAT block (the block right after the 133-byte header).
    Across both corpora every ``YL``/``YR`` axis title reads 900 and every
    ``XB``/``XT`` 0 (243 and 334 objects), every wide horizontal ``Text*``
    box reads 0 (204), and tall ``Text*`` boxes read 900 or 450. ``None`` for
    any other block shape."""
    if len(format_payload) != 103:
        return None
    return int(struct.unpack_from("<H", format_payload, 2)[0])


_TURN_CONTAINMENT = 12  # page units: slack for the stored anchor against the stored box


def opj_turned_note_centre(
    payload: bytes,
    frame: tuple[int, int, int, int] | None,
    page: tuple[int, int] | None,
) -> tuple[float, float] | None:
    """The centre of an upward-reading (quarter-turned) note's box in page units, or ``None``.

    Origin reports a turned note's ``x`` / ``y`` as the CENTRE of its turned box (read back on 64
    notes of 6 files: the point equals ``left + width / 2``, ``top + height / 2`` to a page unit
    on every one, ledger F-1063), and the header box is that box whenever it holds the note's own
    anchor point: the stored anchor lies inside it. Where the anchor falls outside the box (XRD1's
    two peak labels: the box is 154 units left of Origin's) the box is not proven and ``None`` is
    returned, never a guess.
    """
    box = opj_object_box(payload)
    fracs = opj_text_fractions(payload)
    if box is None or fracs is None or frame is None:
        return None
    if opj_page_attached(payload):
        if page is None:
            return None
        ax, ay = fracs[0] * page[0], fracs[1] * page[1]
    else:
        ax = frame[0] + fracs[0] * (frame[2] - frame[0])
        ay = frame[1] + fracs[1] * (frame[3] - frame[1])
    slack = _TURN_CONTAINMENT
    if not (box[0] - slack <= ax <= box[2] + slack and box[1] - slack <= ay <= box[3] + slack):
        return None
    return (box[0] + box[2]) / 2.0, (box[1] + box[3]) / 2.0


def opj_object_anchor(
    payload: bytes,
    frame: tuple[int, int, int, int] | None,
    page: tuple[int, int] | None,
) -> tuple[float, float] | None:
    """The object's anchor point in PAGE units (see :func:`opj_object_fractions`
    for which point that is), or ``None`` when it cannot be placed: no frame,
    or a page-attached object without a decoded page size (never guessed)."""
    fracs = opj_text_fractions(payload)
    if frame is None or fracs is None:
        return None
    fl, ft, fr, fb = frame
    if opj_page_attached(payload):
        if page is None:
            return None
        anchor_x, anchor_y = fracs[0] * page[0], fracs[1] * page[1]
    else:
        anchor_x = fl + fracs[0] * (fr - fl)
        anchor_y = ft + fracs[1] * (fb - ft)
    box = opj_object_box(payload)
    if box is not None:
        dx = anchor_x - box[0]
        dy = anchor_y - box[3]
        if dx > 0 > dy and abs(dx + dy) <= 0.25 * dx:
            return float(box[0]), float(box[3])
    return anchor_x, anchor_y


def opj_object_fractions(
    payload: bytes,
    frame: tuple[int, int, int, int] | None,
    page: tuple[int, int] | None = None,
) -> tuple[float, float] | None:
    """Anchor fractions for one ``.opj`` object header (solved 2026-07-06 vs
    the 111-instance annotations oracle; hoisted out of ``figures.py``
    2026-07-11, unchanged). Two independent position fields exist: the
    FRACTION pair (the text anchor — exact for every unrotated object,
    bordered or not) and the page-unit bounding BOX (post-rotation
    geometry). For a 90-degree-rotated label the fraction pair stores only
    the PRE-rotation anchor, which lands at exactly ``(+d, -d)`` page units
    from the box's bottom-left — the signature of rotation about the first
    character's baseline point (d = the font ascent; measured
    equal-magnitude on every rotated corpus instance, XRD's 46 peak
    labels). A bordered horizontal label's anchor sits at
    ``(+inset, -boxheight+inset)`` instead — never the equal-magnitude
    diagonal — so the test is geometric, not a corpus threshold. Rotated:
    anchor at the box bottom-left (the text-start corner Origin itself
    reports); everything else: the fraction pair (the pre-2026-07-06
    behaviour, still exact for those).

    A PAGE-attached object (:func:`opj_page_attached`) stores page fractions
    instead; they are converted to this layer's frame fractions, which needs
    the page size and the frame (``None`` without them, never guessed)."""
    fracs = opj_text_fractions(payload)
    if fracs is None:
        return None
    if not opj_page_attached(payload):
        if frame is None:
            return fracs
        anchor = opj_object_anchor(payload, frame, page)
        fl, ft, fr, fb = frame
        if anchor is None or anchor == (fl + fracs[0] * (fr - fl), ft + fracs[1] * (fb - ft)):
            return fracs  # unrotated: the stored pair itself, exactly as before
        return page_point_fractions(anchor[0], anchor[1], frame)
    anchor = opj_object_anchor(payload, frame, page)
    if anchor is None or frame is None:
        return None
    return page_point_fractions(anchor[0], anchor[1], frame)


def record_fractions(r: TextRecord) -> tuple[float, float] | None:
    """``(frac_a, frac_b)`` of the ``.opju`` text object ``r`` when its point is an unrotated,
    visible, layer-fraction top-left corner, or ``None`` (omitted, never guessed).

    The pair is the unpacked header's two float64 (F-441); an object attached to the page or to the
    data (F-359), a rotated one (F-338), a hidden one, or one whose anchor names another point of
    the box is not a layer-fraction corner.
    """
    if r.attach != 0 or r.rotation != 0 or r.hidden or r.anchor not in (0, 1):
        return None
    if r.anchor == 0 and r.halign != 0:
        return None
    if not (_plausible(r.a) and _plausible(r.b)):
        return None
    return r.a, r.b


def build_mark(
    fracs: tuple[float, float] | None,
    lines: list[str],
    x_from: float,
    x_to: float,
    y_from: float,
    y_to: float,
    x_log: bool = False,
    y_log: bool = False,
) -> dict[str, Any] | None:
    """One positioned annotation mark ``{"text", "x", "y"}`` — or ``None``
    when the position never decoded or no user text survives cleanup.

    ``lines`` are the object's raw recovered text runs, one per line; they go
    through the exact same cleanup pipeline as the flat ``annotations`` field
    (auto-title/legend filtering, internal-noise drop, rich-text decode) and
    re-join with ``"\\n"`` — one mark per text OBJECT, multi-line preserved.
    """
    if fracs is None:
        return None
    kept = [t for t in lines if not _AUTO_TITLE.match(t) and "\\l(" not in t]
    cleaned = [clean_richtext(t) for t in _clean_annotations(kept)]
    text = "\n".join(s for s in cleaned if s.strip())
    if not text:
        return None
    x, y = frac_to_data(fracs[0], fracs[1], x_from, x_to, y_from, y_to, x_log, y_log)
    return {"text": text, "x": x, "y": y}

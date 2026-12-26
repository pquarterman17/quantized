"""Thread-safe matplotlib render scope shared by every server-side figure export.

Why this exists (the concurrent-export bug, 2026-09-27): FastAPI runs the sync
export routes in a threadpool, so a ``POST /api/export/figure`` issued while the
publication preview (``/api/export/figure-page``) was still rendering ran two
matplotlib renders at once, and one failed with ``IndexError: pop from empty
list`` (or a spurious mathtext ``ParseException`` -> 422, or a valid ``$...$``
label silently de-mathed). matplotlib is not thread-safe, and the export path
leans on two pieces of process-global state that pure OO use cannot avoid:

- **the mathtext parser** -- ``MathTextParser._parser`` is ONE class-level
  ``_mathtext.Parser`` shared by every figure; its ``parse`` resets and pops a
  per-parse ``_state_stack``, so an interleaved parse empties the other's stack.
  Every ``$...$`` label and every log-axis tick label (``$\\mathdefault{10^{2}}$``)
  goes through it, as does ``figure_labels.safe_mathtext_label``'s trial parse.
- **rcParams** -- ``rc_context`` mutates the one global ``rcParams`` dict and
  restores a snapshot on exit, so two overlapping contexts leak one render's
  typography into the other and can leave the process-global style changed.
  matplotlib has no per-figure rcParams: artists read the global dict at
  construction/draw time, so a style can only be scoped by time, not by figure.

So the whole render (rc scope + build + layout + ``savefig``) is serialized by
ONE process-wide re-entrant lock, ``RENDER_LOCK`` (now in the matplotlib-free
sibling ``calc.render_lock``, imported here and re-exported so existing
callers/tests keep working). Renders are CPU-bound Python holding the GIL
almost throughout, so serializing them costs essentially no throughput. It is
an ``RLock`` because renders nest (a figure-page panel runs
``safe_mathtext_label`` and ``draw_series_axes`` inside the page's own scope).
The acquire is BOUNDED (``RENDER_LOCK_TIMEOUT_S``): a stuck or pathologically
slow render must fail its own request with a retryable ``RenderLockTimeout``
(mapped to HTTP 503 by ``routes._errors``) rather than block every other
export -- and hog a threadpool token each -- forever.

Everything else is kept free of global state: figures are built with the
object-oriented API (``matplotlib.figure.Figure`` + an explicit Agg canvas, via
``new_figure``) -- never pyplot, so there is no global figure registry
(``Gcf``) to register into or ``plt.close`` from -- and the export-wide rc
defaults (``svg.fonttype = "none"``, ``pdf.fonttype = 42``) are applied per
render inside the scope instead of by mutating the global ``rcParams`` at
import time. ``new_figure`` also asserts (loudly -- ``RuntimeError``, not a
silent no-op) that it is only ever called from inside a ``render_scope``: the
lock is a correctness requirement, not a convention a future renderer could
accidentally skip.

matplotlib's own backend selection is left alone (no import-time
``matplotlib.use("Agg")``): the OO path here always attaches its own
``FigureCanvasAgg`` explicitly and never touches pyplot's backend, so there is
nothing for a global backend switch to protect -- and forcing one used to
force-switch a notebook/desktop caller's own pyplot backend as a side effect
of merely importing this module.

Pure layer: no fastapi/pydantic. Lock ordering: a renderer's lazy
cross-import mid-render takes ``quantized.heavy_import``'s import lock while
``RENDER_LOCK`` is held; never the reverse (a ``heavy_imports``
block only imports, and no module takes ``RENDER_LOCK`` at import time --
``tests/test_heavy_import_guard.py`` and
``tests/test_render_lock_import_time.py``), so there is no ordering hazard.
"""

from __future__ import annotations

import functools
from collections.abc import Callable, Iterator, Mapping
from contextlib import contextmanager
from contextvars import ContextVar
from io import BytesIO
from typing import Any, ParamSpec, TypeVar

import matplotlib
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc.figure_axes3d_fit import fit_axes3d
from quantized.calc.figure_bundled_fonts import ensure_bundled_fonts
from quantized.calc.figure_clabel import thin_contour_labels
from quantized.calc.figure_headroom_fit import fit_headroom
from quantized.calc.figure_heavy_markers import rasterize_heavy_markers
from quantized.calc.figure_interleave import seat_curves_under_notes
from quantized.calc.figure_legend_face import see_through_legends
from quantized.calc.figure_legend_fit import fit_legends
from quantized.calc.figure_legend_memo import memoize_best_legends
from quantized.calc.figure_legend_seat import settle_legends
from quantized.calc.figure_note_face import face_notes
from quantized.calc.figure_note_frame import keep_notes_in_frame
from quantized.calc.figure_page_even import even_numbers
from quantized.calc.figure_peak_labels import place_marked_peak_labels
from quantized.calc.figure_polar_labels import rethin_radius_labels
from quantized.calc.figure_probe import probe_of
from quantized.calc.figure_reduction import reduced_kwargs
from quantized.calc.figure_ring_fit import fit_ring_numbers
from quantized.calc.figure_script_fonts import add_script_fonts
from quantized.calc.figure_svg_fonts import add_generic_family
from quantized.calc.figure_table_beside import fit_legends_around_layers, place_beside_tables
from quantized.calc.figure_text_memo import memoize_text_layouts
from quantized.calc.figure_tick_fit import fit_ticks
from quantized.calc.figure_title_fit import TYPED_SIZE, fit_titles
from quantized.calc.render_lock import (
    RENDER_LOCK,
    RENDER_LOCK_TIMEOUT_S,
    RenderLockTimeout,
    acquire_render_lock,
    render_lock_is_held,
)

__all__ = [
    "BASE_RC",
    "MAX_RASTER_PIXELS",
    "RENDER_LOCK",
    "RENDER_LOCK_TIMEOUT_S",
    "RenderLockTimeout",
    "check_preview_size",
    "check_raster_size",
    "in_render_scope",
    "new_figure",
    "pdf_page_sink",
    "render_scope",
    "savefig_bytes",
    "settle_figure",
]

# A multi-page PDF being assembled (``calc.figure_pdf_pages``): while set, a
# PDF ``savefig_bytes`` adds the figure as the next page instead of returning
# bytes, so every renderer becomes a page source without knowing it.
pdf_page_sink: ContextVar[Any] = ContextVar("pdf_page_sink", default=None)

# A raster export above this many pixels would allocate gigabytes (4 bytes a
# pixel, plus the PNG/TIFF encoder's copy) and get the whole server OOM-killed.
MAX_RASTER_PIXELS = 400_000_000
_RASTER_FORMATS = ("png", "tiff", "tif", "jpg", "jpeg", "webp")

P = ParamSpec("P")
R = TypeVar("R")

# Export-wide rc defaults, applied under every render's own rc (a caller's rc
# wins on a clash). svg.fonttype "none": editable SVG <text>, not glyph
# outlines. pdf.fonttype 42 is the PDF analogue of that same intent --
# matplotlib's own default (3) embeds each glyph as a Type 3 "draw procedure"
# (bespoke per-document, not a real font program), which several PDF/print
# pipelines (and some journal submission checkers) reject or rasterize; 42
# wraps the actual TrueType outlines as a real, embedded, selectable font
# (Type 0 / CIDFontType2) instead (PRIMARY_SOFTWARE_AUDIT_PLAN P3.6 -- found
# via ``tests/test_export_copy_figure_vector.py``, which pins the embedded
# subtype and fails under the matplotlib default). ps.fonttype 42 does the same
# for EPS (gap-audit-2 #16): real embedded fonts, not Type 3 procedures.
# text.hinting "none": matplotlib's default runs the font's TrueType bytecode, which rounds every
# glyph advance to whole pixels AT THE EXPORT'S DPI. That moved a title's measured width by 2-10 %
# with the dpi (and 2-5 % from the screen's canvas, whose advances are linear), so the title fit
# decided differently on screen, at 100 dpi and at 300 dpi. Unhinted advances scale linearly:
# width in points is the same at every dpi and equals the canvas (tests/test_text_metric_parity).
BASE_RC: Mapping[str, Any] = {
    "svg.fonttype": "none",
    "pdf.fonttype": 42,
    "ps.fonttype": 42,
    "text.hinting": "none",
    # Layout is measured at the figure's own dpi: a host matplotlibrc must not move it.
    # 100 is matplotlib's default (tests/test_export_host_rc).
    "figure.dpi": 100.0,
}


@contextmanager
def render_scope(rc: Mapping[str, Any] | None = None) -> Iterator[None]:
    """Hold ``RENDER_LOCK`` (bounded -- see ``RENDER_LOCK_TIMEOUT_S``) and
    apply ``BASE_RC`` + ``rc`` for one render.

    Everything that builds, lays out, draws or saves a figure must run inside
    this scope -- the lock is what makes the ``rc_context`` (global rcParams)
    and the shared mathtext parser safe under the threadpool. Raises
    ``RenderLockTimeout`` (never blocks forever) when the lock cannot be
    acquired within ``RENDER_LOCK_TIMEOUT_S`` -- routes map that to HTTP 503.
    """
    ensure_bundled_fonts()  # Arimo (the figure face) joins matplotlib's font list once
    # text.usetex is forced off whatever the user's matplotlibrc says: labels
    # come from imported files and must never be handed to a TeX program.
    merged: dict[str, Any] = {**BASE_RC, **(rc or {}), "text.usetex": False}
    # (matplotlib's RcParams Literal-key type is impractical with the dynamic
    # font.<generic> key the styles use -- hence the targeted ignore.)
    # memoize_best_legends: a "best" legend is scored once per layout, not on
    # every placement (5 per export; see calc/figure_legend_memo.py).
    # memoize_text_layouts: a text is laid out once, not at every measurement.
    with (
        acquire_render_lock(),
        matplotlib.rc_context(merged),  # type: ignore[arg-type]
        memoize_best_legends(),
        memoize_text_layouts(),
    ):
        yield


@contextmanager
def typed_text(ov: Mapping[str, Any], page: Any = None) -> Iterator[None]:
    """For one render: a text size the request typed (``font_size`` / ``label_size``) is the
    user's, so the title fit wraps such titles and never shrinks them. An Origin page scales its
    own ``label_size`` (``page.ticks`` is True then): that one is not typed."""
    typed = any(k in ov for k in ("font_size", "label_size")) and not (page and page.ticks)
    token = TYPED_SIZE.set(typed)
    try:
        yield
    finally:
        TYPED_SIZE.reset(token)


def in_render_scope(fn: Callable[P, R]) -> Callable[P, R]:
    """Decorator: run ``fn`` inside ``render_scope()`` (BASE_RC only).

    For a render helper that a caller normally invokes inside its own scope
    (the re-entrant lock and the nested rc context then change nothing) but
    that must also be correct -- locked, export rc applied -- when called
    directly.
    """

    @functools.wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        with render_scope():
            return fn(*args, **kwargs)

    return wrapper


def new_figure(**kwargs: Any) -> Figure:
    """A pyplot-free ``Figure`` with an Agg canvas attached.

    Equivalent to ``plt.figure(**kwargs)`` under the Agg backend (same
    ``Figure`` constructor, same ``FigureCanvasAgg``, so ``fig.canvas.draw()``
    and ``savefig`` behave identically) but never registered in pyplot's
    global figure manager, so there is nothing to ``plt.close``. The figure
    is NOT simply "freed when the last reference drops" (a prior version of
    this doc claimed exactly that, incorrectly): a ``Figure`` keeps back-
    references into its own ``Axes``/canvas (a reference cycle, not a simple
    tree), so dropping the last external reference alone only makes it
    eligible for a future cyclic-GC pass, not an immediate free -- the
    caller's own ``fig.clear()`` (if it wants one) or, ultimately, the
    cyclic collector reclaims it. ``Figure.subplots(...)`` replaces
    ``plt.subplots(...)``.

    Must be called from inside a ``render_scope`` -- raises ``RuntimeError``
    otherwise (loudly, rather than building an unlocked, unsafe-to-draw
    ``Figure`` that merely looks fine until two of them race).
    """
    if not render_lock_is_held():
        raise RuntimeError(
            "new_figure() called outside a render_scope() -- every Figure "
            "must be built, drawn and saved while holding RENDER_LOCK (see "
            "calc.figure_render's module doc); wrap the caller in "
            "figure_render.render_scope(...) (or figure_labels.in_render_scope "
            "for a helper meant to be called either nested or standalone)"
        )
    fig = Figure(**kwargs)
    FigureCanvasAgg(fig)
    return fig


def _fit_text(fig: Figure, fmt: str, kwargs: Mapping[str, Any]) -> None:
    """Tick numbers and titles that collide are fitted (``figure_tick_fit``, ``figure_title_fit``).

    A measuring draw is not neutral (a second layout pass can move a legend or a tick), and a
    figure with no collision must be written byte for byte as before. So the collision is looked
    for on a COPY of the figure; only when the copy needed a fix is the same fix made on the real
    figure, which is then written from its (already changed) layout. A figure that cannot be
    copied is written as it is.
    """
    tight = kwargs.get("bbox_inches") == "tight"
    try:
        probe = probe_of(fig)
        probe.canvas.draw()
        rend0 = probe.canvas.get_renderer()  # type: ignore[attr-defined]
        fig.__dict__["_qz_plot_sizes"] = [
            (float(a.get_window_extent(rend0).width), float(a.get_window_extent(rend0).height))
            for a in probe.axes
        ]  # the plots as laid out, before any fit (the detector's 60 % floor reads it)
        ticks = fit_ticks(probe, draw=False)
        n = ticks
        if ticks:
            probe.canvas.draw()
        moved = fit_titles(probe, tight=tight, draw=False)
        n += moved
        if moved:
            probe.canvas.draw()
        n += fit_headroom(probe)  # before the legend: it looks for a place in the final range
        n += fit_legends(probe)
        if fit_headroom(probe):  # a legend below took height: a text rests on the top line again
            n += 1 + fit_legends(probe)
        n += thin_contour_labels(probe)
        n += fit_axes3d(probe)
        n += fit_ring_numbers(probe)
        n += rethin_radius_labels(probe)  # a circle its legend made smaller
        ops = list(probe.__dict__.get("_qz_ops", ()))
        if keep_notes_in_frame(probe):  # an imported note over its frame's edge: moved back in
            n += 1
            ops.append(keep_notes_in_frame)
        faced = face_notes(probe)  # an imported note that data or a tick crosses: a paper face
        if faced:
            n += 1
            ops.extend(faced)
        if not (n or ops):
            return
    except Exception:
        return
    if ticks:  # the real figure is measured (drawn with its data) only for what ticks need
        fit_ticks(fig)
    for op in ops:
        op(fig)


def check_raster_size(w_in: float, h_in: float, dpi: float) -> None:
    """``ValueError`` when a ``w_in`` x ``h_in`` raster at ``dpi`` exceeds ``MAX_RASTER_PIXELS``."""
    if w_in * h_in * dpi * dpi > MAX_RASTER_PIXELS:
        raise ValueError(
            f"a {w_in:g} x {h_in:g} in figure at {dpi:g} dpi is "
            f"{w_in * h_in * dpi * dpi / 1e6:,.0f} megapixels; the limit is "
            f"{MAX_RASTER_PIXELS / 1e6:,.0f}. Lower the dpi or the page size, or export PDF/SVG."
        )


def check_preview_size(request: Mapping[str, Any]) -> None:
    """``check_raster_size`` on a preview's requested page, before anything is laid out or drawn
    (an absent side is a preset's, a few inches)."""
    check_raster_size(
        request.get("width_in") or 10.0, request.get("height_in") or 10.0,
        request.get("dpi") or 100,
    )


def settle_figure(fig: Figure, fmt: str, kwargs: Mapping[str, Any]) -> None:
    """The last fits before ``fig`` is written: after them every text stands where the file has it.
    A page is settled earlier, to be judged (``figure_page_plan``), and then written as judged."""
    add_script_fonts(fig)  # CJK text: a font that has it, before anything is measured
    _fit_text(fig, fmt, kwargs)
    even_numbers(fig)  # a guarded page: every axis still reads as a scale
    place_beside_tables(fig)  # last: right of what the fits settled (figure_table_beside)
    fit_legends_around_layers(fig)  # and a legend off an inset or image the layout put it on
    see_through_legends(fig)  # every exported legend: one see-through face, opaque frame
    for ax in fig.axes:  # layout and legends are final: peak labels are laid out for this figure
        place_marked_peak_labels(ax)
    settle = getattr(fig, "_qz_settle_layout", None)  # figure_layout: text grown after the layout
    if callable(settle):
        settle()
    settle_legends(fig)  # a legend above its frame or in a place of its own, on the final frame
    seat_curves_under_notes(fig)  # last: a right axis' curve does not strike a note through


def savefig_bytes(
    fig: Figure, fmt: str, *, svg_text_as_paths: bool = False, **kwargs: Any
) -> bytes:
    """``fig.savefig`` into an in-memory buffer, returning its bytes.

    Dedupes the ``BytesIO() + savefig(...) + buf.getvalue()`` boilerplate
    every renderer repeated verbatim (11 call sites as of the 2026-09-27
    sweep, including ``figure_multivar``'s own local ``_savefig``). Must be
    called inside the caller's own ``render_scope`` -- ``savefig``, like
    every other figure operation, is not thread-safe on its own.

    ``svg_text_as_paths`` (PR #492 "Copy Figure"): for ``fmt="svg"`` only,
    save with ``svg.fonttype = "path"`` instead of ``BASE_RC``'s ``"none"``,
    so every glyph (mathtext included) is written as a path outline and the
    SVG depends on no installed font -- what a clipboard paste into an app
    lacking the render's fonts (DejaVu Sans, cmsy10) needs. The SVG
    backend reads that rcParam while drawing, i.e. inside this ``savefig``,
    so scoping it here is enough. Ignored for every other format (raster and
    PDF bytes are unchanged). Default ``False``: live, editable ``<text>``.
    """
    if not fig.__dict__.pop("_qz_settled", False):
        settle_figure(fig, fmt, kwargs)
    rasterize_heavy_markers(fig, fmt, kwargs)  # over 20,000 markers: rasterized in a vector figure
    kwargs = reduced_kwargs(fig, fmt, kwargs)  # a page laid out wider and drawn smaller
    pages = pdf_page_sink.get()
    if pages is not None and fmt == "pdf":
        pages.savefig(fig, **kwargs)
        return b""
    if fmt in _RASTER_FORMATS:
        w_in, h_in = fig.get_size_inches()
        dpi = float(kwargs.get("dpi") or fig.dpi)
        check_raster_size(w_in, h_in, dpi)
    buf = BytesIO()
    if svg_text_as_paths and fmt == "svg":
        # Nested inside the caller's render_scope (RENDER_LOCK held), so this
        # rc_context is as safe as that scope's own.
        with matplotlib.rc_context({"svg.fonttype": "path"}):
            fig.savefig(buf, format=fmt, **kwargs)
    else:
        fig.savefig(buf, format=fmt, **kwargs)
    if fmt == "svg" and not svg_text_as_paths:
        return add_generic_family(buf.getvalue())  # no font installed: still a sans face
    return buf.getvalue()

"""The Origin-project part of an import: decoded graph figures plus the
project-level fidelity manifest.

Pure ``io`` (moved here from ``routes/_originfigures.py``, which re-exports
it): the import route and ``qz convert --to dwk`` (``io/origin_convert.py``)
build the same figures and manifest from the same function. It composes the
pure ``io.origin_project`` functions: figure extraction
(``.opj`` / ``.opju`` record shapes), the loss-aware assessment
(``fidelity.assess_origin_figures``), and the container completeness
diagnostic (``integrity.apply_container_integrity`` -- a file shorter than
its header records is reported as truncated; parse rules are unchanged).
"""

from __future__ import annotations

import struct
from collections.abc import Mapping
from typing import Any, Literal

from quantized.datastruct import DataStruct
from quantized.io.origin_project.element_scale import apply_element_scale
from quantized.io.origin_project.fidelity import (
    OriginFidelityManifest,
    assess_origin_figures,
    book_source_names,
    origin_figure_decode_failure,
)
from quantized.io.origin_project.figures import extract_figures
from quantized.io.origin_project.graph_preview import PreviewDiagnostic
from quantized.io.origin_project.integrity import apply_container_integrity
from quantized.io.origin_project.layer_frame_lines import lend_box_sides
from quantized.io.origin_project.opj_graph_windows import unrecovered_graph_windows
from quantized.io.origin_project.opju_auto_titles import apply_auto_titles
from quantized.io.origin_project.opju_embedded_graphs import unrecovered_embedded_graphs
from quantized.io.origin_project.opju_error_bars import attach_error_bars
from quantized.io.origin_project.opju_figure_pipeline import opju_figures
from quantized.io.origin_project.opju_graph_pages import (
    GraphPageReport,
    unrecovered_graph_pages,
)
from quantized.io.origin_project.opju_legend_presence import apply_legend_listing
from quantized.io.origin_project.opju_memo import import_scoped
from quantized.io.origin_project.opju_packed_fit_pages import add_packed_fit_pages
from quantized.io.origin_project.opju_second_axis import split_second_axis
from quantized.io.origin_project.progress import ImportProgress, scaled
from quantized.io.origin_project.worksheet_fidelity import worksheet_fidelity_summary

__all__ = ["origin_figures_and_fidelity"]


def _attached(progress: ImportProgress | None) -> ImportProgress | None:
    """The second half of the figure stage: the attached fit pages' own layers."""
    second = scaled(progress, 0.5, 1.0)
    if second is None:
        return None
    return lambda fraction, message: second(
        fraction, message.replace("figures", "attached fit pages")
    )


@import_scoped
def origin_figures_and_fidelity(
    raw: bytes,
    suffix: str,
    books: list[DataStruct],
    primary: DataStruct | None = None,
    progress: ImportProgress | None = None,
) -> tuple[list[dict[str, Any]], OriginFidelityManifest]:
    """``(actionable figures, fidelity manifest)`` for one Origin project.

    ``primary`` (the book the import returns in full): the ``.opju``
    worksheet decode's own loss report (``metadata["origin_worksheet_fidelity"]``)
    is folded in as ``origin_fidelity["worksheet"]`` — a short, bounded
    summary (``io.origin_project.worksheet_fidelity``) — so worksheet losses
    are shown at import time instead of sitting unread in metadata.

    ``progress`` (``progress.py``) hears the graph layers being read (the first half of
    its range), then those of the attached fit pages; it may raise to stop the import.
    """
    container: Literal["opj", "opju"] = "opj" if suffix == ".opj" else "opju"
    missed = GraphPageReport(0, [])
    embedded: tuple[int, list[dict[str, str]]] = (0, [])
    try:
        if container == "opj":
            # an error-bar plot's bars drawn on the curve it decorates, if proven
            raw_figs = attach_error_bars(extract_figures(raw), books)
            raw_figs = apply_auto_titles(raw_figs, books)  # %(?X) / %(?Y): the first curve's name
            raw_figs = apply_legend_listing(raw_figs)  # a plot the legend text leaves out: no row
            preview_diagnostics: list[PreviewDiagnostic] = []
        else:
            raw_figs, preview_diagnostics = opju_figures(
                raw, books, primary, scaled(progress, 0, 0.5)
            )
            # a fit page kept in a packed attachment that the stored layers never reach: opened from
            # the spliced file where its structure proves it (opju_packed_fit_pages, F-990)
            raw_figs = add_packed_fit_pages(
                raw_figs,
                raw,
                books,
                lambda spliced: opju_figures(spliced, books, primary, _attached(progress))[0],
            )
            # LAST, so every page rule above saw Origin's own layers: a layer with curves on its
            # second Y axis becomes one layer per scale (F-1600)
            raw_figs = split_second_axis(raw_figs)
        figs, fidelity = assess_origin_figures(
            # an empty layer is not imported, its axes are drawn (F-1531); sizes as drawn (F-1540)
            apply_element_scale(lend_box_sides(raw_figs)),
            container=container,
            source_names=book_source_names(books),
            preview_diagnostics=preview_diagnostics,
        )
        if container == "opju":
            # a page counts as recovered when one of its layers is IMPORTED:
            # a page whose decoded layers were all filtered (no curves, no
            # source) is still reported, with Origin's saved preview
            imported = {str(f.get("name")) for f in figs}
            missed = unrecovered_graph_pages(raw, imported)
            embedded = unrecovered_embedded_graphs(raw, imported)
    except (IndexError, ValueError, ArithmeticError, KeyError, struct.error):
        # Figures are an optional nicety; a decode hiccup on a malformed or
        # truncated project must degrade to "no figures", never fail the
        # whole import (the data books already succeeded above).
        figs = []
        fidelity = origin_figure_decode_failure(container=container)
    manifest = apply_container_integrity(fidelity, raw, container)
    if container == "opj":
        # .opj graph windows the layer gate skips (``opj_graph_windows``),
        # reported in the same shape as the .opju pages below.
        try:
            names = unrecovered_graph_windows(raw)
        except (IndexError, ValueError, ArithmeticError, KeyError, struct.error):
            names = []  # same degrade-not-fail rule as the figures above
        missed = GraphPageReport(len(names), [{"page_name": n} for n in names])
    if missed.missing or missed.unattributed:
        # A graph window the figure decoder could not read is diagnosed, not
        # silently absent ("no graph records found" would then be untrue).
        code = "graphs_not_recovered" if missed.missing else "graph_content_unattributed"
        omissions = [o for o in manifest["omissions"] if o != "no_graph_records"]
        manifest = {**manifest, "omissions": sorted({*omissions, code})}
        if missed.missing:
            manifest["unrecovered_graph_count"] = missed.missing
            manifest["unrecovered_graphs"] = [dict(g) for g in missed.pages]
    if embedded[0]:
        # fit-report / sparkline graphs inside a workbook (opju_embedded_graphs):
        # listed apart, not as lost user graphs -- their data are the report's
        # or the sheet's own columns
        manifest["embedded_graph_count"] = embedded[0]
        manifest["embedded_graphs"] = embedded[1]
    worksheet = primary.metadata.get("origin_worksheet_fidelity") if primary is not None else None
    if isinstance(worksheet, Mapping):
        manifest = {**manifest, "worksheet": worksheet_fidelity_summary(worksheet)}
    return figs, manifest

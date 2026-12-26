// "Export page…" command body for the spatial Origin multi-panel view
// (ORIGIN_FILE_DECODE_PLAN #54 residual): renders the current
// `store.spatialPanels` at their TRUE decoded page coordinates (`pageRect`,
// #54 Stage 2) through the SAME /api/export/figure-page route the Figure
// Page composer uses (lib/figurepage.ts), but assembled straight from the
// decoded layout instead of a user-picked grid. Kept out of appCommands.ts
// (that module's own store-size ratchet, same discipline as
// lib/exportFigureCommand.ts / lib/pageSetupCommand.ts).
//
// PRIMARY_SOFTWARE_AUDIT_PLAN P3.4 (safe cancel for long export operations):
// this command does NOT route through lib/exportActive.ts's shared
// chokepoint (it resolves N panels' datasets, not one active dataset, and
// has its own params dialog in between) — see this file's own doc for why —
// so it registers its OWN pendingOps entry with the exact same
// AbortController + `controller.signal.aborted` cancel-detection shape that
// module uses, rather than inventing a different mechanism. `beginOp` sits
// AFTER `askParams` below, matching every actual exportActive CALLER
// (exportFigureCommand.ts, copyFigureCommand.ts all prompt first, then hand
// the result to exportActive) — an earlier version of this file registered
// the op BEFORE the dialog, which not only diverged from that convention but
// made the resulting Cancel control unreachable in practice: ParamDialog's
// backdrop `onMouseDown` resolves the dialog with `null` before a click
// anywhere behind it (including a Cancel control drawn under the backdrop)
// ever reaches that control.

import { FORMAT_LABELS, VECTOR_FORMAT } from "./exportFields";
import { askParams, type ParamField } from "../components/overlays/ParamDialog";
import { savedSince, saveMark } from "./download";
import { rememberFigureExport } from "./exportAgain";
import { figureSaver } from "./figureDelivery";
import { noteFigureFormat } from "./quickExportPrefs";
import { coerceParams, type ParamValues } from "./params";
import { exportFigurePage } from "./api";
import { spatialPanelsOf } from "./composition";
import { cancelled, type StoreGet } from "./exportActive";
import { GREYSCALE_FIELD } from "./exportFigureCommand";
import { canvasLineWidth } from "./plotTemplates";
import { spatialWindowRefusals, windowSpatialSheets } from "./panelRowRanges";
import { analysisData } from "./rowstate";
import { chooseExcludedRows, pageExcludedChoiceMatters } from "./excludedRowsChoice";
import type { ExcludedRowsGhoster } from "./figureSpec";
import { canExportFramedPage, figureUsesFrames, framedPage, readablePage } from "./framedPageExport";
import { isOrdinalPage, ordinalPage, ORDINAL_NOTE, screenStageBox } from "./ordinalPageExport";
import { spatialPlottedChannels, type SpatialPanel } from "./multipanel";
import { chosenPageSize, originPageRef, originWidthIn, smallestTextPt, SMALL_TEXT_PT } from "./originPageScale";
import { toInches } from "./pageGeometry";
import { pageSizeFields } from "./pageSizeFields";
import type { PageUnit } from "./pagesetup";
import { buildSpatialPageRequest, canExportSpatialPage, withSpatialGhosts } from "./spatialPageExport";
import { beginOp, endOp } from "../store/pendingOps";
import { toast } from "../store/toasts";
import { collectStatPanelSpecs } from "./statPanelExport";
import type { FigurePageSpec } from "./api/figurePage";
import type { Dataset } from "./types";
import { queryAllAnywhere } from "./focusedDoc";

/** Plot > Export figure..., Export PDF... and Export SVG... on a multi-panel page: the page's own panels, never one overlaid
 *  plot of the dataset's columns. Every opener comes here (`lib/exportFigureCommand`, `lib/exportFigureView`), so the one
 *  rule decides: the screen's frame layout (`lib/framedPageExport`), or the page's own export when the user set a page
 *  size. A page this cannot draw is refused with the reason, never exported as something else. `fmt` pre-selects Format. */
export function runSpatialFigureExport(s: StoreGet, fmt?: string, again?: ParamValues, quick = false): Promise<void> {
  return runExportSpatialPageCommand(s, { figure: true, fmt, again, quick });
}

/** The layer of `panels` the page cannot draw, as the reason to name it (the layer's own note, when it has one), or
 *  undefined when every layer plots something. A page with an empty frame is never written (F-566): the file would show
 *  a frame the screen fills with a note. A statistics panel plots through its own request, so it is not empty. */
export function emptyLayerReason(panels: readonly SpatialPanel[] | null): string | undefined {
  const empty = panels?.find((p) => !p.stat && (p.emptyNote || spatialPlottedChannels(p).length === 0));
  return empty ? (empty.emptyNote ?? "a layer plots no curve") : undefined;
}

/** Resolve every panel's dataset to full data first (the #38 lazy-book
 *  discipline every other export path follows — a pending preview must
 *  never export small), then build + submit the export request.
 *
 *  FIGURE_AUTHORING_WORKFLOW_PLAN F4.4's flat-path row-exclusion fix applies
 *  here too: each panel's dataset is resolved through `analysisData`, not
 *  its raw `.data`, so an excluded row or one the Data Filter drops is gone
 *  from the exported page the same way it is gone from the on-screen spatial
 *  grid — `analysisData` is the identity fast-path when neither is active,
 *  so an unedited dataset's export stays byte-identical. */
export async function runExportSpatialPageCommand(s: StoreGet, opts: { figure?: boolean; fmt?: string; again?: ParamValues; quick?: boolean } = {}): Promise<void> {
  const st = s();
  const panels = spatialPanelsOf(st.composition);
  // "Export figure" lays the decoded frames out as the screen does (lib/framedPageExport); "Export page" never does,
  // it needs the true page.
  const framed = !!opts.figure && figureUsesFrames(panels, st.pageSetup);
  // A page whose layer positions did not decode is drawn by the screen as an equal grid; "Export figure" exports it as that
  // (lib/ordinalPageExport). "Export page" has no true page to draw, so it keeps refusing and points to Export figure.
  const ordinal = !!opts.figure && isOrdinalPage(panels);
  const screen = ordinal ? screenStageBox(document, panels!.length) : null;
  const what = opts.figure ? "export figure" : "export page";
  // A page is exported whole or not at all: a layer the page cannot draw (a pie, a layer of drop lines, `emptyNote`) would be an
  // empty frame in the file, so such a page is refused and names what is missing.
  const missingLayer = emptyLayerReason(panels);
  if (missingLayer) {
    const msg = `${what}: this page has a layer the export cannot draw, and a page with an empty frame is never written. ${missingLayer}`;
    st.setStatus(msg);
    toast(msg, "danger");
    return;
  }
  if (!framed && !ordinal && !canExportSpatialPage(panels, st.pageSetup)) {
    const msg = opts.figure
      ? "export figure: only some of the page's panels have a decoded frame position, so the page cannot be drawn faithfully"
      : canExportFramedPage(panels)
        ? `export page: ${st.pageSetup ? "a layer has no page position, or stands so far off this page that its y axis or over half its plot would be cut" : "this page's size did not decode, so no panel has a page position (the frames did)"}: use Export figure, which lays them out as the screen does`
        : isOrdinalPage(panels)
          ? "export page: this page's layout was not stored in the Origin file, so it has no page to draw: use Export figure, which lays it out as the screen does"
          : "export page: needs a decoded page and every panel's page position: use Export figure, which exports the graph as the screen shows it";
    st.setStatus(msg);
    toast(msg, "danger");
    return;
  }
  // An Origin page of proven size is offered at its TRUE size, and every mark and letter on it keeps Origin's size relative to
  // the page at any size the user picks (`lib/originPageScale.ts`, F-470): the dialog's width and height, blank = the true size.
  const trueIn = !framed ? originWidthIn(panels!) : null;
  const ps0 = st.pageSetup;
  const trueSize = trueIn != null && ps0 && originPageRef(panels!, null)
    ? { ...ps0, width: trueIn, height: (trueIn * ps0.height) / ps0.width, unit: "in" as const, aspectDerived: true }
    : null;
  // Prompt BEFORE registering anything — see this file's header. Neither
  // dialog field depends on the resolved panel data, so there is no reason
  // to resolve first and every reason (the ParamDialog backdrop-swallows-
  // the-Cancel-control bug that reason names) not to.
  const fields: ParamField[] = [
    {
      key: "fmt",
      label: "Format",
      type: "select",
      default: opts.fmt ?? "pdf",
      options: ["pdf", "svg", "eps", "png", "tiff"],
      optionLabels: FORMAT_LABELS,
      hint: "PDF / SVG / EPS are vector; PNG / TIFF are raster",
    },
    {
      key: "dpi",
      label: "DPI (raster)",
      disabledIf: VECTOR_FORMAT,
      type: "number",
      default: 300,
      hint: "Resolution for PNG / TIFF (50-1200); ignored by vector",
    },
    // PRIMARY_SOFTWARE_AUDIT_PLAN P3.3 residual: reuse the single-figure
    // dialog's own field (lib/exportFigureCommand.ts) rather than
    // duplicating it — the label/hint must never drift between the two
    // export dialogs. Threaded below as ONE page-level choice applied to
    // EVERY panel's own figure spec (PagePanel.greyscale is per-panel on
    // the backend, but this dialog offers no per-panel UI, so "on" means
    // "on for the whole page"). A facet panel would grey too (U2), though
    // `spatialPanelFigure` never emits `.facets` today.
    ...(ordinal ? pageSizeFields(null, `${ORDINAL_NOTE} (${screen ? "the window's proportions" : "the default proportions, no window shows it"}). Blank = that shape, sized from the rows`) : []),
    ...(framed ? pageSizeFields(null, "blank = sized from the panels' own layout; this is the figure's size, not Origin's page") : []),
    ...(trueSize ? pageSizeFields(trueSize, sizeHint(panels!, trueSize)) : []),
    GREYSCALE_FIELD,
  ];
  // "Export figure again": the last answers over this page's own defaults, nothing asked.
  const params = opts.again
    ? coerceParams({ ...Object.fromEntries(fields.map((f) => [f.key, f.default])), ...opts.again }, fields)
    : await askParams(opts.figure ? "Export figure" : "Export page", fields, { confirmLabel: "Export" });
  if (!params) return;
  const unit = (params.unit as PageUnit | undefined) ?? "in";
  const inches = (v: unknown): number | null => (v === "" || v == null || !(Number(v) > 0) ? null : toInches(Number(v), unit));
  const layout = ordinal ? ordinalPage(panels!, screen, inches(params.width), inches(params.height)) : framed ? framedPage(panels!, inches(params.width), inches(params.height)) : null;
  // the chosen page (true size by default) of an Origin page of proven size: its width in inches
  const chosen = trueSize ? chosenPageSize(trueSize, params) : null;
  const controller = new AbortController();
  const opId = beginOp("Exporting page…", () => controller.abort());
  try {
    const entries = await Promise.all(
      panels!.map(async (p) => {
        const ds = await s().resolveDataset(p.datasetId);
        return ds ? ([p.datasetId, ds] as const) : null;
      }),
    );
    if (controller.signal.aborted) {
      cancelled(s, "export"); // cancelled while resolving panel datasets
      return;
    }
    const statSpecs = await collectStatPanelSpecs(panels!, controller.signal); // each statistics panel's own request body
    if ("refusal" in statSpecs) {
      if (controller.signal.aborted) cancelled(s, "export");
      else {
        const msg = `${what}: ${statSpecs.refusal}`;
        s().setStatus(msg);
        toast(msg, "danger");
      }
      return;
    }
    const missing = entries.some((e) => e === null);
    const live0 = s();
    // Each panel's rows, as the grid draws them (lib/panelRowRanges, the one function both call): the plot's window on the
    // panels of ITS sheet, a panel's own window on that panel. A window that cannot be applied refuses, as every figure export.
    const loaded = entries.filter((e): e is readonly [string, Dataset] => e !== null).map(([, ds]) => ds);
    const view = { rowRange: live0.rowRange, panelRowRanges: live0.panelRowRanges, panelViews: live0.panelViews, activeId: live0.activeId };
    const refusal = spatialWindowRefusals(panels!, loaded, view)[0];
    if (refusal) {
      const msg = `${what}: ${refusal}`;
      s().setStatus(msg);
      toast(msg, "danger");
      return;
    }
    const windowed = windowSpatialSheets(st.composition, panels!, loaded, view);
    // a note or shape the stage does not draw (outside its panel's canvas) is not drawn on the page either (lib/spatialMarksOnCanvas)
    const { withoutOffCanvasMarks } = await import("./spatialMarksOnCanvas");
    const cells = new Map(queryAllAnywhere<HTMLElement & { qzPlot?: uPlot; qzIndex?: number }>(".qzk-spatial-panel .uplot").map((el) => [el.qzIndex, el.qzPlot] as const));
    const windowedPanels = withoutOffCanvasMarks(spatialPanelsOf(windowed.composition) ?? panels!, (i) => cells.get(i)) as SpatialPanel[];
    const pagePanels = layout
      ? (ordinal ? ordinalPage(windowedPanels, screen, layout.pageSetup.width, layout.pageSetup.height) : framedPage(windowedPanels, layout.pageSetup.width, layout.pageSetup.height))!.panels
      : windowedPanels;
    const full = new Map(windowed.sheets.map((ds) => [ds.id, ds] as const));
    const datasets = new Map([...full].map(([id, ds]) => [id, analysisData(ds) ?? ds.data] as const));
    const live = s();
    // the reference every Origin size is scaled by: the whole page ("Export page"), or the frames' box ("Export figure")
    const originRef = originPageRef(windowedPanels, layout ? pagePanels : null);
    const smallest = originRef ? smallestTextPt(windowedPanels) : null;
    if (smallest != null && smallest < SMALL_TEXT_PT) toast(`${what}: the smallest text comes out at ${smallest.toFixed(1)} pt, hard to read below ${SMALL_TEXT_PT} pt; choose a larger size`, "info");
    const pageSetup = chosen && live.pageSetup ? { ...live.pageSetup, width: chosen.w, height: chosen.h, unit: "in" as const, aspectDerived: true } : null;
    const build = (greyExcluded?: ExcludedRowsGhoster): FigurePageSpec | null =>
      missing
        ? null
        : buildSpatialPageRequest(
            pagePanels,
            datasets,
            layout?.pageSetup ?? pageSetup ?? (live.pageSetup && readablePage(pagePanels, live.pageSetup)),
            {
              xFmt: live.xFmt,
              yFmt: live.yFmt,
              showGrid: live.showGrid,
              showAxisBox: live.showAxisBox,
              autoSeriesStyles: live.autoSeriesStyles,
              defaultTrace: live.defaultTrace,
              lineWidth: canvasLineWidth(live.plotTemplate, live.defaultLineWidth),
              greyscale: params.greyscale as boolean,
              statSpecs: statSpecs.specs,
              legendLook: live.legendLook,
              originRef,
              ...(live.pageSetup?.background ? { pageBackground: live.pageSetup.background } : {}),
              pageNote: (id, i) => live.originFigures.find((e) => e.id === id)?.figure.page_notes?.[i],
            },
            greyExcluded && ((figure, id) => withSpatialGhosts(figure, full.get(id)!, greyExcluded)),
          );
    // F4.2c (a): a page with excluded rows asks "greyed or omitted?", and
    // the grid draws them the same way (`Stage/spatialPanelFetch.ts`).
    const picked = await chooseExcludedRows(build, pageExcludedChoiceMatters, live.excludedDisplay);
    if (!picked || controller.signal.aborted) {
      cancelled(s, "export");
      return;
    }
    const spec = picked.value;
    if (!spec) {
      const msg = `${what} failed: a panel's dataset or page geometry is no longer available`;
      s().setStatus(msg);
      toast(msg, "danger");
      return;
    }
    const fmt = params.fmt as string;
    // The plot's layers ride the panel each belongs to; what the page leaves out is said (lib/layerPanels).
    const { withPageLayers } = await import("./layerPanelsSpec");
    const layered = withPageLayers(spec, live.layers, live.datasets, panels!, !ordinal);
    if (layered.note) toast(layered.note, "info");
    const mark = saveMark();
    await exportFigurePage(
      { ...layered.spec, fmt, dpi: params.dpi as number, filename: opts.figure ? "origin_figure" : "origin_page" },
      controller.signal,
      opts.figure ? figureSaver(s, !!opts.quick) : undefined,
    );
    if (controller.signal.aborted) {
      cancelled(s, "export"); // race guard — see exportActive.ts's own doc
      return;
    }
    toast(savedSince(mark) ?? `exported ${opts.figure ? "origin_figure" : "origin_page"}.${fmt}`, "ok", { replaces: "file-saved" });
    if (opts.quick) noteFigureFormat(fmt);
    else if (opts.figure) rememberFigureExport(s(), { fmt, run: (f) => runExportSpatialPageCommand(s, { figure: true, again: { ...params, fmt: f }, quick: true }) });
  } catch (e: unknown) {
    if (controller.signal.aborted || (e as Error | null)?.name === "AbortError") {
      cancelled(s, "export");
      return;
    }
    const msg = `${what} failed: ${e instanceof Error ? e.message : "error"}`;
    s().setStatus(msg);
    toast(msg, "danger");
  } finally {
    endOp(opId);
  }
}

/** The size fields' hint on an Origin page: what the size is, and a warning when the smallest text would be hard to read. */
function sizeHint(panels: readonly SpatialPanel[], size: { width: number }): string {
  const small = originPageRef(panels, null) && size.width > 0 ? smallestTextPt(panels) : null;
  const base = "Origin's own page size; marks and lines keep their size relative to the page at any size, text keeps a fixed size. Change the width or the height alone and the other follows";
  return small != null && small < SMALL_TEXT_PT ? `${base}. The smallest text is ${small.toFixed(1)} pt here` : base;
}

// The "Export figure…" File command body — extracted from appCommands.ts
// (MAIN_PLAN #16, Append workspace) under that file's own store-size
// ratchet (architecture.test.ts's STORE_PINS): a couple of lines were
// needed for the new "Append workspace (.dwk)…" command, and this was the
// largest self-contained, no-JSX command body available to offset them.
// Pure orchestration: prompts for format/style/dpi/greyscale/labels, then
// calls the export API against the active dataset — no React/store coupling
// beyond the `StoreGet` handle every command closure already takes.
//
// The spec itself is built by `lib/figureSpecStage.buildStageFigureSpec` (MAIN_PLAN
// #35; routed through the canonical-document adapter as of F2.5b), shared
// verbatim with "Copy figure" so a pasted figure and an exported one cannot
// drift. This file now owns only the DIALOG and the download verb.

import { askParams, type ParamField, type ParamValues } from "../components/overlays/ParamDialog";
import { rememberFigureExport } from "./exportAgain";
import { figureSaver } from "./figureDelivery";
import { noteFigureFormat } from "./quickExportPrefs";
import { coerceParams } from "./params";
import { exportFigure } from "./api/figures";
import { BLANK_TITLE } from "./sharedAxisTitle";
import { AUX_VIEW_HAS_OWN_EXPORT, auxFigureViewShown } from "./auxFigureView";
import { exportFigurePage } from "./api/figurePage";
import { exportActive, type StoreGet } from "./exportActive";
import { exportPeakOverlay } from "./exportPeakMarkers";
import { exportTarget, targetStillActive } from "./exportTarget";
import { spatialPanelsOf } from "./composition";
import { routeFigureTarget } from "./figureTarget";
import type { FigureSpec } from "./api/figures";
import type { FigureRenderOpts } from "./figureSpec";
import { buildStageFigureSpec } from "./figureSpecStage";
import { overlayDropTracker } from "./overlayDropNotice";
import { PRESET_ORDER, presetLabelAt, presetLabels } from "./figurePresets";
import { chooseExcludedRows } from "./excludedRowsChoice";
import { excludedChoiceMatters } from "./excludedRowsExport";
import { defaultPageSetup } from "./pageGeometry";
import { pageSetupFromFields, pageSizeCm, pageSizeFields } from "./pageSizeFields";
import { confirmScreenOnlyExport } from "./screenOnlyExport";
import { stackExportView, stackLeftOutNote, stackPageRequest } from "./stackPageExport";
import { exportStatFigure } from "./statFigureCommands";
import { activeStatExporter } from "./statStageBridge";
import type { Dataset } from "./types";
import { toast } from "../store/toasts";
import { FORMAT_LABELS, VECTOR_FORMAT } from "./exportFields";
import { exportDpiFor, exportFormatFor, exportPrefs, exportPrefsSlot, withExportPrefs } from "./exportPrefs";

/** PRIMARY_SOFTWARE_AUDIT_PLAN P3.3's "Greyscale (print-safe)" checkbox — the
 *  Export-figure dialog's own first boolean field. Exported so every OTHER
 *  export dialog that embeds a `FigureSpec` (lib/exportPageCommand.ts's page
 *  export) reuses this exact field instead of duplicating the label/hint text
 *  and risking the two drifting apart. */
export const GREYSCALE_FIELD: ParamField = {
  key: "greyscale",
  label: "Grayscale (print-safe)",
  type: "boolean",
  default: false,
  hint: "Export only — the on-screen plot stays colored; forces a gray ramp plus dash/marker cycling",
};

/** Asked only when the plot has peaks to mark (lib/exportPeakMarkers.ts). */
const peakMarkersField = (): ParamField => ({
  key: "peak_markers", label: "Peak markers", type: "boolean", default: exportPrefs().peakMarkers,
  hint: "Draw a dot on each found or fitted peak, with a legend entry; remembered for every export, Copy figure and report",
});

/** Format, style and DPI — the dialog's first three fields, and all a stat
 *  plot's export takes (its titles come from the stage). */
const OUTPUT_FIELDS: ParamField[] = [
  {
    key: "fmt",
    label: "Format",
    type: "select",
    default: "pdf",
    options: ["pdf", "svg", "eps", "png", "tiff"],
    optionLabels: FORMAT_LABELS,
    hint: "PDF / SVG / EPS are vector; PNG / TIFF are raster",
  },
  {
    key: "style",
    label: "Style",
    type: "select",
    default: "default",
    options: [...PRESET_ORDER],
    optionLabels: presetLabels(),
    // the page fields below can change the size the preset names: the chosen row then reads "Custom (w × h cm)"
    labelsFor: (v) => ({ [String(v.style)]: presetLabelAt(String(v.style), pageSizeCm(v)) }),
    hint: "Publication preset: sets font, size, line width, grid",
  },
  {
    key: "dpi",
    label: "DPI (raster)",
    disabledIf: VECTOR_FORMAT,
    type: "number",
    default: 300,
    hint: "Resolution for PNG / TIFF (50–1200); ignored by vector",
  },
];

/** The output fields with the Format answer pre-selected (the palette's
 *  "Export PDF…" / "Export SVG…"); `undefined` keeps the dialog's own default. */
function outputFields(fmt: string | undefined): ParamField[] {
  // Preferences ▸ Export seeds each field (lib/exportPrefs); unset prefs keep
  // the literals above. A calibrated preset's DPI wins over the DPI pref.
  const p = exportPrefs();
  const dpi = exportDpiFor(p.stylePreset, 300);
  return OUTPUT_FIELDS.map((f) =>
    f.key === "fmt" ? { ...f, default: fmt ?? exportFormatFor() }
    : f.key === "style" ? { ...f, default: p.stylePreset }
    : f.key === "dpi" && dpi !== undefined ? { ...f, default: dpi } : f);
}

/** `buildSpec` replaces the focused Stage plot as the figure's source while
 *  keeping this dialog and `exportActive`'s chokepoint — the Graph Builder's
 *  encoded export (`lib/plotEncodingExport.ts`) is its one caller. `fmt`
 *  pre-selects the dialog's Format (still editable). */
export async function runExportFigureCommand(
  s: StoreGet,
  buildSpec?: (stem: string, ds: Dataset, o: FigureRenderOpts) => FigureSpec,
  fmt?: string,
  /** Quick export: the settings to use, so nothing is asked. */
  again?: ParamValues,
  /** Quick export: no dialog, the file goes by lib/figureDelivery's rule, and the graph's record is left as it is. */
  quick = false,
): Promise<void> {
  // A map (or a non-figure window) in front: its own export, or a reason (lib/figureTarget). A caller
  // that brings its own spec builder (Graph Builder) exports its own plot.
  if (!buildSpec && routeFigureTarget(s, "export")) return;
  // Refuse before the dialog: `exportActive` would refuse anyway, but only
  // after every field below had been answered.
  if (!s().datasets.some((d) => d.id === s().activeId)) {
    const msg = "Nothing to export: import or select a dataset first.";
    s().setStatus(msg);
    toast(msg, "info");
    return;
  }
  // A Plots2 / polar-map view has its own Export: refuse before any question is asked (M1).
  if (!buildSpec && auxFigureViewShown(s())) {
    s().setStatus(AUX_VIEW_HAS_OWN_EXPORT);
    toast(AUX_VIEW_HAS_OWN_EXPORT, "info");
    return;
  }
  // Stat mode exports the stat plot on screen through the stage's own export.
  const stat = buildSpec ? null : activeStatExporter(s());
  // Name the figure the dialog will write, and keep it pinned (audit A2/D2).
  const target = exportTarget(s);
  if (!target) return;
  const dialogTitle = target.title;
  const reopen = () => runExportFigureCommand(s, buildSpec, fmt, again, quick);
  const ask = (fields: ParamField[]): Promise<ParamValues | null> =>
    again ? Promise.resolve(coerceParams({ ...Object.fromEntries(fields.map((f) => [f.key, f.default])), ...again }, fields)) : askParams(dialogTitle, fields, { confirmLabel: "Export" }); // live check: the button read "Run"
  /** Remember these answers for this graph; a title or label typed as the graph already has it follows the graph. */
  const remember = (answers: ParamValues, fields: ParamField[]): void => {
    if (quick || buildSpec) return noteFigureFormat(String(answers.fmt));
    const kept = Object.fromEntries(Object.entries(answers).filter(([key, value]) => {
      if (["fmt", "style", "dpi", "greyscale"].includes(key)) return true;
      return ["title", "x_label", "y_label", "y2_label"].includes(key) && value !== fields.find((f) => f.key === key)?.default;
    }));
    rememberFigureExport(s(), { fmt: String(answers.fmt), run: (f) => runExportFigureCommand(s, undefined, undefined, { ...kept, fmt: f }, true) });
  };
  if (stat) {
    const p = await ask(outputFields(fmt));
    if (p && await targetStillActive(s, target, reopen)) {
      if (await exportStatFigure(s, stat, String(p.fmt), { style: String(p.style), dpi: Number(p.dpi), save: figureSaver(s, quick) })) remember(p, outputFields(fmt));
    }
    return;
  }
  // A multi-panel page exports as its own panels, whichever opener asked (Export figure…, Export PDF…, Export SVG…): the quick dialog's
  // one request is a single overlaid plot of the dataset's columns, which is not what the screen shows (lib/exportPageCommand).
  if (!buildSpec && !s().statMode && !s().polarMode && spatialPanelsOf(s().composition)) {
    const m = await import("./exportPageCommand");
    return m.runSpatialFigureExport(s, fmt, again, quick);
  }
  // Audit #5: the figure size (the window's page — the SAME `pageSetup` Page
  // setup edits, lib/pageSizeFields.ts) and the secondary axis' label are
  // part of the export, so the dialog asks for them too.
  const hasY2 = (s().y2Keys?.length ?? 0) > 0;
  // An imported single-panel Origin page opens at its true size (F-530): blank would be the preset's, which Origin's is not.
  const seed = s().pageSetup ? null : (await import("./originPageScale")).originSeedPage(s().seriesStyles);
  const shown = buildSpec || s().polarMode ? undefined : s().datasets.find((d) => d.id === s().activeId);
  const marksPeaks = !!shown && exportPeakOverlay(shown, s()) !== null;
  const fields: ParamField[] = [
    ...outputFields(fmt),
    ...pageSizeFields(s().pageSetup ?? seed, seed && !s().pageSetup ? "Origin's own page size: every mark and letter keeps its size on it. Type a width and the height follows" : undefined),
    GREYSCALE_FIELD,
    ...(marksPeaks ? [peakMarkersField()] : []),
    { key: "title", label: "Title", type: "text", default: s().plotTitle, placeholder: "(none)", multiline: s().plotTitle.includes("\n") }, // a one-line box would glue the lines
    {
      key: "x_label",
      label: "X label",
      type: "text",
      default: s().xAxisLabel,
      placeholder: "auto",
      hint: "Blank = derive from the data column",
    },
    { key: "y_label", label: "Y label", type: "text", default: s().yAxisLabel, placeholder: "auto" },
    ...(hasY2 ? [{ key: "y2_label", label: "Y2 label", type: "text" as const, default: s().y2AxisLabel, placeholder: "auto", hint: "Blank = derive from the right-axis column" }] : []),
  ];
  const params = await ask(fields);
  if (!params || !(await targetStillActive(s, target, reopen))) return;
  if (marksPeaks && exportPrefs().peakMarkers !== (params.peak_markers === true)) exportPrefsSlot.save({ ...exportPrefs(), peakMarkers: params.peak_markers === true });
  // The size answer writes the window's page (one undoable step, only when it
  // changed) BEFORE the spec is built, so this export and every later one —
  // Copy figure, the Publication preview, Page setup — agree on it.
  const page = seed && !s().pageSetup
    ? (await import("./originPageScale")).originPageFromFields(params, seed)
    : pageSetupFromFields(params, s().pageSetup, defaultPageSetup);
  if (JSON.stringify(page) !== JSON.stringify(s().pageSetup)) s().setPageSetup(page);
  // Blank label fields mean "derive from the data" → send undefined, not "".
  // Guarded (not a bare `as string`): coerceParams now guarantees every field
  // key is present, but this stays defensive — a `.trim()` on a genuinely
  // missing/non-string value must never throw. A throw HERE (building the
  // buildFigureSpec argument) is still inside exportActive's try/catch, but
  // it would abort the export having ALREADY closed the dialog, with no
  // visible feedback beyond a status/toast — never a silent hang, but still
  // worth never triggering (P0.4 finding 15, 2026-07-27 — see
  // ParamDialog.tsx's header comment for the render race that used to make
  // an EARLIER version of this exact pattern throw OUTSIDE exportActive
  // entirely, silently, before exportActive ever ran).
  const asStr = (v: unknown): string => (typeof v === "string" ? v : "");
  // a title Origin hides is BLANK_TITLE (one space): it survives the trim, so the figure draws none, as the canvas does
  const label = (v: unknown): string => (v === BLANK_TITLE ? BLANK_TITLE : asStr(v).trim());
  const xl = label(params.x_label);
  const yl = label(params.y_label);
  const y2l = label(params.y2_label);
  const titleStr = asStr(params.title).trim();
  const opts: FigureRenderOpts = {
    fmt: params.fmt as string,
    style: params.style as string,
    dpi: params.dpi as number,
    title: titleStr,
    xLabel: xl,
    yLabel: yl,
    greyscale: params.greyscale as boolean,
  };
  // F4.2c (a): a figure with excluded rows asks "greyed or omitted?" first.
  await exportActive(s, async (_dsStem, ds, signal) => {
    const stem = target.stem; // the figure's own name, not the dataset's
    const drops = overlayDropTracker(); // an overlay the figure leaves out is reported (lib/overlayDropNotice)
    const picked = await chooseExcludedRows(
      (greyExcluded) => drops.build((onDroppedOverlays, onLeftOut) => {
        const o = { ...opts, greyExcluded };
        const spec = buildSpec ? buildSpec(stem, ds, o) : buildStageFigureSpec(s, ds, stem, o, { onDroppedOverlays, onLeftOut });
        // A typed Y2 label wins for this export, as X/Y do; blank derives.
        return y2l && spec.y2_keys?.length ? { ...spec, y2_label: y2l } : spec;
      }),
      excludedChoiceMatters,
      s().excludedDisplay,
    );
    if (!picked) return false;
    // A per-channel stack exports as its own panels (lib/stackPageExport.ts).
    const stackView = buildSpec ? null : stackExportView(s(), ds);
    const stacked = stackView && stackPageRequest(picked.value, stackView);
    // A stack draws each layer on the panel it belongs to and says which ones it leaves out (lib/stackPageExport).
    const stackNote = stacked && stackView ? stackLeftOutNote(picked.value, stackView) : null;
    const note = [drops.note(picked.value), stackNote && `— ${stackNote}`].filter(Boolean).join(" ");
    const said = stackNote ?? drops.leftOut(picked.value);
    if (said) toast(said, "info"); // as every render warning is: nothing a view leaves out goes unsaid
    if (stacked) { await exportFigurePage(stacked, signal, figureSaver(s, quick)); remember(params, fields); return note; }
    // A view the request still cannot carry (an inset) says so first (lib/screenOnlyExport.ts).
    if (!buildSpec && !(await confirmScreenOnlyExport(s(), picked.value, "Export"))) return false;
    await exportFigure(withExportPrefs(picked.value), signal, figureSaver(s, quick)); // Preferences ▸ Export: transparent / text as paths where unset
    remember(params, fields);
    return note;
  });
}

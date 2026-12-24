// "Export page" of a panel window (docs/panels_own_contract.md, step 6): the window's cells composed onto one page through the
// figure-page route, in the grid the screen lays them out in (`panelGridShape`). Each cell is built from the SAME resolved object the
// screen draws (`panelCells.cellPlotView`: the default view with the cell's own settings over it) through the same figure-document
// adapter every plot window exports through, so a range, scale, step, title, tick format, grid or curve look set on a cell reaches the
// file as it is on the screen. The screen's cell draws a legend only as the window's "Legend" setting says (none by default) and its header (the
// sheet's name, and "· channel" on a cell split to one Y channel) stands above the plot: the file carries the same legends and the name as the panel's title. An axis the user gave no range is
// exported at the range the screen draws. An overlay window is one merged set of axes, not panels, and is refused.
// Lazy: the window's Export button imports it on first click.

import { FORMAT_LABELS, VECTOR_FORMAT } from "../../lib/exportFields";
import { askParams } from "../overlays/ParamDialog";
import { pagePanelSpec } from "../workshops/figurepage/panelResolve";
import { exportFigurePage } from "../../lib/api";
import { LEGEND_FACE_ALPHA } from "../../lib/legendFaceAlpha";
import type { FigurePageSpec } from "../../lib/api/figurePage";
import { cancelled, type StoreGet } from "../../lib/exportActive";
import { GREYSCALE_FIELD } from "../../lib/exportFigureCommand";
import { chooseExcludedRows, pageExcludedChoiceMatters } from "../../lib/excludedRowsChoice";
import { createFigureDocument } from "../../lib/figureDocument";
import { buildFigureSpecFromDocument, type ExcludedRowsGhoster } from "../../lib/figureSpec";
import { resolvedCells, cellPlotView, cellChannelList } from "../../lib/panelCells";
import { cellBaseView } from "../../lib/panelCellView";
import { cellTitleText } from "../../lib/panelChannelCells";
import { withPageGreyscale } from "../../lib/pageGreyscale";
import { panelGridShape } from "../../lib/panelwindow";
import { queryAllAnywhere } from "../../lib/focusedDoc";
import { beginOp, endOp } from "../../store/pendingOps";
import { toast } from "../../store/toasts";
import type { Dataset, DefaultTrace } from "../../lib/types";
import type { CellBody } from "./PanelCell";

/** The range the screen draws on each axis of cell `key` (null where there is no live plot): an axis with no range of its own is exported at
 *  exactly this range, or a log axis would be ranged by matplotlib's own margins (2 to 100 where the screen reads 2 to 10). */
export function drawnRange(key: string): { x: [number, number] | null; y: [number, number] | null } {
  const body = queryAllAnywhere<CellBody>("[data-cell-key]").find((el) => el.dataset.cellKey === key);
  const u = body?.qzPlotRef?.current;
  const get = (id: "x" | "y"): [number, number] | null => {
    const { min, max } = u?.scales[id] ?? {};
    return typeof min === "number" && typeof max === "number" && Number.isFinite(min) && Number.isFinite(max) && min < max ? [min, max] : null;
  };
  return { x: get("x"), y: get("y") };
}

/** The cell's view with the range the screen draws on each axis the user gave no range for (a range typed wins on both). */
export function withDrawnRange(view: ReturnType<typeof cellPlotView>, drawn: ReturnType<typeof drawnRange>): ReturnType<typeof cellPlotView> {
  return { ...view, xLim: view.xLim ?? drawn.x, yLim: view.yLim ?? drawn.y };
}

/** The grid the screen shows window `winId`'s cells in when it wrapped them to fit (lib/panelGridFit.ts), else null: the page is laid out as the
 *  screen shows it, not as a six-column strip the window had no room for. */
export function shownGrid(winId: string): { rows: number; cols: number } | null {
  const el = queryAllAnywhere("[data-panel-window]").find((e) => e.dataset.panelWindow === winId);
  const rows = Number(el?.dataset.rows), cols = Number(el?.dataset.cols);
  return el?.dataset.wrapped && rows >= 1 && cols >= 1 ? { rows, cols } : null;
}

/** Why a window cannot be exported as a page, or null. */
export function panelWindowExportRefusal(layout: string | undefined, cells: number): string | null {
  if (layout === "overlay") return "an overlay window draws every dataset on one set of axes, not as panels: export it from a graph window";
  return cells === 0 ? "this window has no datasets" : null;
}

/** The page request of the cells `sheets` (each already resolved), the grid `rows` x `cols`, built from each cell's resolved view. */
export function buildPanelWindowPage(
  win: { id: string; panel?: { layout: string } },
  views: readonly { sheet: Dataset; view: ReturnType<typeof cellPlotView>; row: number; col: number; legend?: boolean; channel?: number | null }[],
  grid: { rows: number; cols: number },
  opts: { defaultTrace?: DefaultTrace; greyscale?: boolean },
  greyExcluded?: ExcludedRowsGhoster,
): FigurePageSpec {
  const panels = views.map(({ sheet, view, row, col, legend, channel }, k) => {
    const document = createFigureDocument({ id: `cell-${win.id}-${k}`, name: sheet.name, datasetId: sheet.id, view });
    const spec = pagePanelSpec(buildFigureSpecFromDocument(document, sheet, sheet.name, { greyExcluded, defaultTrace: opts.defaultTrace }));
    // the screen's cell draws a legend only where the window's "Legend" setting says so, and its header is the sheet's name
    const figure = { ...spec, overrides: { ...spec.overrides, legend: { ...spec.overrides?.legend, show: !!legend, ...(legend ? { loc: "upper right" } : {}) } } };
    // as on the screen: the plot's background as a see-through face (LEGEND_FACE_ALPHA) unless the user set one
    const own = spec.text_fonts?.legend;
    if (legend) figure.text_fonts = { ...spec.text_fonts, legend: { ...own, bg: own?.bg ?? "axes", bg_alpha: own?.bg_alpha ?? LEGEND_FACE_ALPHA, ...(own?.bg === undefined && own?.bg_alpha === undefined ? { bg_auto: true } : {}) } };
    return { figure, row, col, label: "", title: cellTitleText(sheet, channel ?? null) };
  });
  return withPageGreyscale({ rows: grid.rows, cols: grid.cols, panels, label_format: "none" }, opts.greyscale);
}

export async function runExportPanelWindowCommand(s: StoreGet, winId: string): Promise<void> {
  const st = s();
  const win = st.plotWindows.find((w) => w.id === winId && w.kind === "panel");
  const resolved = win ? resolvedCells(win, st.datasets) : null;
  const refusal = !win || !resolved ? "this window is no longer open" : panelWindowExportRefusal(win.panel?.layout, resolved.panels.length);
  if (refusal || !win || !resolved) {
    const msg = `export page: ${refusal}`;
    st.setStatus(msg);
    toast(msg, "danger");
    return;
  }
  const params = await askParams("Export page", [
    { key: "fmt", label: "Format", type: "select", default: "pdf", options: ["pdf", "svg", "eps", "png", "tiff"], optionLabels: FORMAT_LABELS, hint: "PDF / SVG / EPS are vector; PNG / TIFF are raster" },
    { key: "dpi", label: "DPI (raster)", disabledIf: VECTOR_FORMAT, type: "number", default: 300, hint: "Resolution for PNG / TIFF (50-1200); ignored by vector" },
    GREYSCALE_FIELD,
  ], { confirmLabel: "Export" });
  if (!params) return;
  const controller = new AbortController();
  const opId = beginOp("Exporting page…", () => controller.abort());
  try {
    const sheets = await Promise.all(resolved.panels.map((p) => s().resolveDataset(p.datasetId)));
    if (controller.signal.aborted) return void cancelled(s, "export");
    if (sheets.some((d) => !d)) {
      const msg = "export page failed: a dataset of this window is no longer available";
      s().setStatus(msg);
      toast(msg, "danger");
      return;
    }
    const wrapped = shownGrid(win.id);
    const grid = wrapped ?? panelGridShape(win.panel?.layout ?? "grid", resolved.panels.length);
    const channels = cellChannelList(win, st.datasets); // a cell split to one Y channel exports that channel only
    const views = resolved.shown.map((p, k) => ({ sheet: sheets[k] as Dataset, view: withDrawnRange(cellPlotView(p, cellBaseView(sheets[k] as Dataset, channels[k])), drawnRange(resolved.keys[k])), row: wrapped ? Math.floor(k / wrapped.cols) : p.row, col: wrapped ? k % wrapped.cols : p.col, legend: win.panel?.legend === "all" || (win.panel?.legend === "first" && k === 0), channel: channels[k] }));
    const live = s();
    const build = (grey?: ExcludedRowsGhoster): FigurePageSpec | null => buildPanelWindowPage(win, views, grid, { defaultTrace: live.defaultTrace, greyscale: params.greyscale as boolean }, grey);
    const picked = await chooseExcludedRows(build, pageExcludedChoiceMatters, live.excludedDisplay);
    if (!picked || controller.signal.aborted) return void cancelled(s, "export");
    const spec = picked.value;
    if (!spec) return;
    const fmt = params.fmt as string;
    await exportFigurePage({ ...spec, fmt, dpi: params.dpi as number, filename: "panel_window" }, controller.signal);
    if (controller.signal.aborted) return void cancelled(s, "export");
    toast(`exported panel_window.${fmt}`, "ok", { replaces: "file-saved" });
  } catch (e: unknown) {
    if (controller.signal.aborted) return void cancelled(s, "export");
    const msg = `export page failed: ${e instanceof Error ? e.message : "error"}`;
    s().setStatus(msg);
    toast(msg, "danger");
  } finally {
    endOp(opId);
  }
}

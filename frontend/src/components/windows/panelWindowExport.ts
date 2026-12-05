// "Export page" of a panel window (docs/panels_own_contract.md, step 6): the window's cells composed onto one page through the
// figure-page route, in the grid the screen lays them out in (`panelGridShape`). Each cell is built from the SAME resolved object the
// screen draws (`panelCells.cellPlotView`: the default view with the cell's own settings over it) through the same figure-document
// adapter every plot window exports through, so a range, scale, step, title, tick format, grid or curve look set on a cell reaches the
// file as it is on the screen. The screen's cell draws no legend and its header (the sheet's name) stands above the plot: the file
// carries no legend and the name as the panel's title. An overlay window is one merged set of axes, not panels, and is refused.
// Lazy: the window's Export button imports it on first click.

import { askParams } from "../overlays/ParamDialog";
import { pagePanelSpec } from "../workshops/figurepage/panelResolve";
import { exportFigurePage } from "../../lib/api";
import type { FigurePageSpec } from "../../lib/api/figurePage";
import { cancelled, type StoreGet } from "../../lib/exportActive";
import { GREYSCALE_FIELD } from "../../lib/exportFigureCommand";
import { chooseExcludedRows, pageExcludedChoiceMatters } from "../../lib/excludedRowsChoice";
import { createFigureDocument } from "../../lib/figureDocument";
import { buildFigureSpecFromDocument, type ExcludedRowsGhoster } from "../../lib/figureSpec";
import { resolvedCells, cellPlotView } from "../../lib/panelCells";
import { withPageGreyscale } from "../../lib/pageGreyscale";
import { panelGridShape } from "../../lib/panelwindow";
import { beginOp, endOp } from "../../store/pendingOps";
import { toast } from "../../store/toasts";
import type { Dataset, DefaultTrace } from "../../lib/types";

/** Why a window cannot be exported as a page, or null. */
export function panelWindowExportRefusal(layout: string | undefined, cells: number): string | null {
  if (layout === "overlay") return "an overlay window draws every dataset on one set of axes, not as panels: export it from a plot window";
  return cells === 0 ? "this window has no datasets" : null;
}

/** The page request of the cells `sheets` (each already resolved), the grid `rows` x `cols`, built from each cell's resolved view. */
export function buildPanelWindowPage(
  win: { id: string; panel?: { layout: string } },
  views: readonly { sheet: Dataset; view: ReturnType<typeof cellPlotView>; row: number; col: number }[],
  grid: { rows: number; cols: number },
  opts: { defaultTrace?: DefaultTrace; greyscale?: boolean },
  greyExcluded?: ExcludedRowsGhoster,
): FigurePageSpec {
  const panels = views.map(({ sheet, view, row, col }, k) => {
    const document = createFigureDocument({ id: `cell-${win.id}-${k}`, name: sheet.name, datasetId: sheet.id, view });
    const spec = pagePanelSpec(buildFigureSpecFromDocument(document, sheet, sheet.name, { greyExcluded, defaultTrace: opts.defaultTrace }));
    // the screen's cell draws no legend, and its header is the sheet's name
    const figure = { ...spec, overrides: { ...spec.overrides, legend: { ...spec.overrides?.legend, show: false } } };
    return { figure, row, col, label: "", title: sheet.name };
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
    { key: "fmt", label: "Format", type: "select", default: "pdf", options: ["pdf", "svg", "eps", "png", "tiff"], hint: "PDF / SVG / EPS are vector; PNG / TIFF are raster" },
    { key: "dpi", label: "DPI (raster)", type: "number", default: 300, hint: "Resolution for PNG / TIFF (50-1200); ignored by vector" },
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
    const grid = panelGridShape(win.panel?.layout ?? "grid", resolved.panels.length);
    const views = resolved.shown.map((p, k) => ({ sheet: sheets[k] as Dataset, view: cellPlotView(p), row: p.row, col: p.col }));
    const live = s();
    const build = (grey?: ExcludedRowsGhoster): FigurePageSpec | null => buildPanelWindowPage(win, views, grid, { defaultTrace: live.defaultTrace, greyscale: params.greyscale as boolean }, grey);
    const picked = await chooseExcludedRows(build, pageExcludedChoiceMatters, live.excludedDisplay);
    if (!picked || controller.signal.aborted) return void cancelled(s, "export");
    const spec = picked.value;
    if (!spec) return;
    const fmt = params.fmt as string;
    await exportFigurePage({ ...spec, fmt, dpi: params.dpi as number, filename: "panel_window" }, controller.signal);
    if (controller.signal.aborted) return void cancelled(s, "export");
    toast(`exported panel_window.${fmt}`, "ok");
  } catch (e: unknown) {
    if (controller.signal.aborted) return void cancelled(s, "export");
    const msg = `export page failed: ${e instanceof Error ? e.message : "error"}`;
    s().setStatus(msg);
    toast(msg, "danger");
  } finally {
    endOp(opId);
  }
}

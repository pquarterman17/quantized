// An Origin page that CANNOT be opened says why. A Library open of a page whose first layer is bound to no
// imported sheet (SOP_meas `Graph47`, `Graph46`, `fig_SOPsearchProcess`: every curve is left out because its sheet is
// not proven, `curve_sheet_omitted`) used to do nothing at all, so the plot that was on screen before stayed there
// looking like the page the user had asked for. This names the page, counts the curves with no proven sheet, and says
// where to go. It rides the apply chunk (`originApplyRun` re-exports it): only a refused open reaches it.
import { figureLayerFamily, figureLabel, type OriginFigureEntry } from "../lib/originFigures";
import { omittedCurveLines } from "../lib/originCurveOmissions";
import { layerName } from "../lib/originLeftOutLayers";
import { originPreviewDataUrl } from "../lib/originPreview";
import { plural } from "../lib/plural";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

/** The left-out reasons that are about a curve's sheet; any other is worded by its own line (a 3D plot has a sheet). */
const SHEET = /sheet|book|^column_not|^x_not_(imported|resolved)|^x_column|_unresolved$|^loose/;

/** The refusal's text for `entry`'s page, from the whole layer family. Pure. */
export function originNotOpenedMessage(entry: OriginFigureEntry, all: OriginFigureEntry[]): string {
  const family = figureLayerFamily(entry, all);
  const layers = family.length || 1;
  const left = family.reduce((n, e) => n + (e.figure.stat_layer ? 0 : (e.figure.curve_sheet_omitted?.length ?? 0)), 0);
  const picture = family.some((e) => originPreviewDataUrl(e.figure.saved_preview) != null);
  const other = family.flatMap((e) => (e.figure.stat_layer ? [] : (e.figure.curve_sheet_omitted ?? []))).some((o) => SHEET.test(o.reason))
    ? undefined : family.flatMap((e) => omittedCurveLines(e.figure))[0];
  const maps = family.filter((e) => e !== entry && e.datasetId && (e.figure.map || e.figure.ternary)).map((e) => e.figure.layer ?? 1);
  const drawsOnlyFunctions = family.some((e) => e.figure.curves?.length) && family.every((e) => (e.figure.curves ?? []).every((c) => c.function));
  const why = other && left > 0
    ? `${other}${left > 1 ? ` (and ${left - 1} more curve${plural(left - 1)})` : ""}`
    : left === 0 && drawsOnlyFunctions
    ? "it plots only functions (y = f(x)), and no imported sheet belongs to it"
    : left > 0
    ? `${left} curve${plural(left)} of its ${layers} layer${plural(layers)} ${left === 1 ? "has" : "have"} no proven data sheet`
    : `its data sheet${entry.figure.source_hint ? ` ("${entry.figure.source_hint}")` : ""} is not among the imported books`;
  const open = maps.length ? ` ${layerName({ layers_joined: maps }).replace(/^l/, "L")} ${maps.length > 1 ? "are color maps: open their own rows" : "is a color map: open its own row"} under this graph.` : "";
  return `${figureLabel(entry)} was not opened: ${why}.${open} The graph on screen is the one before, not this page. `
    + `Recover… on its Library row says why for each curve${picture ? "; ▣ shows Origin's saved picture" : ""}.`;
}

/** Report the refused open in the status line and a danger toast. Never mutates the plot. */
export function reportOriginNotOpened(get: () => AppState, entry: OriginFigureEntry): void {
  const msg = originNotOpenedMessage(entry, get().originFigures);
  get().setStatus(msg, "danger");
  toast(msg, "danger");
}

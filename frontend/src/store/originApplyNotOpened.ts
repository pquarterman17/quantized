// An Origin page that CANNOT be opened says why (F-375). A Library open of a page whose first layer is bound to no
// imported sheet (SOP_meas `Graph47`, `Graph46`, `fig_SOPsearchProcess`: every curve is left out because its sheet is
// not proven, `curve_sheet_omitted`) used to do nothing at all, so the plot that was on screen before stayed there
// looking like the page the user had asked for. This names the page, counts the curves with no proven sheet, and says
// where to go. It rides the apply chunk (`originApplyRun` re-exports it): only a refused open reaches it.
import { figureLayerFamily, figureLabel, type OriginFigureEntry } from "../lib/originFigures";
import { originPreviewDataUrl } from "../lib/originPreview";
import { plural } from "../lib/plural";
import { toast } from "./toasts";
import type { AppState } from "./useApp";

/** The refusal's text for `entry`'s page, from the whole layer family. Pure. */
export function originNotOpenedMessage(entry: OriginFigureEntry, all: OriginFigureEntry[]): string {
  const family = figureLayerFamily(entry, all);
  const layers = family.length || 1;
  const left = family.reduce((n, e) => n + (e.figure.curve_sheet_omitted?.length ?? 0), 0);
  const picture = family.some((e) => originPreviewDataUrl(e.figure.saved_preview) != null);
  const why = left > 0
    ? `${left} curve${plural(left)} of its ${layers} layer${plural(layers)} ${left === 1 ? "has" : "have"} no proven data sheet`
    : `its data sheet${entry.figure.source_hint ? ` ("${entry.figure.source_hint}")` : ""} is not among the imported books`;
  return `${figureLabel(entry)} was not opened: ${why}, so it cannot be drawn. The plot on screen is still the one before, `
    + `not this page. Recover… on its Library row says why for each curve${picture ? `, and ▣ shows Origin's saved picture of it` : ""}.`;
}

/** Report the refused open in the status line and a danger toast. Never mutates the plot. */
export function reportOriginNotOpened(get: () => AppState, entry: OriginFigureEntry): void {
  const msg = originNotOpenedMessage(entry, get().originFigures);
  get().setStatus(msg, "danger");
  toast(msg, "danger");
}

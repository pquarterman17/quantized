// Quick export: one click, no dialog. The format is the "Quick export format"
// preference (asked once, the first time); the settings are this graph's last
// export from the Export figure window, else the Preferences defaults. Where the
// file goes is lib/figureDelivery.ts's business.

import { askParams } from "../store/paramDialog";
import { toast } from "../store/toasts";
import { AUX_VIEW_HAS_OWN_EXPORT, auxFigureViewShown } from "./auxFigureView";
import type { StoreGet } from "./exportActive";
import { lastFigureExport } from "./exportAgain";
import { FORMAT_LABELS } from "./exportFields";
import { runExportFigureCommand } from "./exportFigureCommand";
import { EXPORT_FORMATS, exportFormatFor } from "./exportPrefs";
import { routeFigureTarget } from "./figureTarget";
import { quickExportFormat, quickExportSlot, type QuickExportPrefs } from "./quickExportPrefs";

async function chooseFormat(): Promise<boolean> {
  const answer = await askParams("Quick export", [{
    key: "format",
    label: "Quick export format",
    type: "select",
    default: exportFormatFor(),
    options: ["last", ...EXPORT_FORMATS],
    optionLabels: { last: "Last used", ...FORMAT_LABELS },
  }], { confirmLabel: "Export", message: "Every Quick export uses this. You can change it in Preferences, under Export." });
  if (!answer) return false;
  quickExportSlot.save({ ...quickExportSlot.load(), format: answer.format as QuickExportPrefs["format"] });
  return true;
}

export async function runQuickExport(s: StoreGet): Promise<void> {
  // Settle what cannot be exported before the first-time question.
  if (routeFigureTarget(s, "export")) return;
  if (!s().datasets.some((d) => d.id === s().activeId)) {
    const msg = "Nothing to export: import or select a dataset first.";
    s().setStatus(msg);
    toast(msg, "info");
    return;
  }
  if (auxFigureViewShown(s())) {
    s().setStatus(AUX_VIEW_HAS_OWN_EXPORT);
    toast(AUX_VIEW_HAS_OWN_EXPORT, "info");
    return;
  }
  if (!quickExportFormat() && !(await chooseFormat())) return;
  const fmt = quickExportFormat()!;
  try {
    const last = lastFigureExport(s());
    if (last) await last.run(fmt);
    else await runExportFigureCommand(s, undefined, undefined, { fmt }, true);
  } catch (e) {
    const msg = `export failed: ${e instanceof Error ? e.message : "error"}`;
    s().setStatus(msg, "danger");
    toast(msg, "danger");
  }
}

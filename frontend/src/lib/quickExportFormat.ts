// Quick export's name on its button and menu row, with the format once one is
// known. Eager, so it only reads the slot (lib/quickExportPrefs.ts owns it).

import { readPrefSlot } from "./prefSlots";

export const QUICK_EXPORT_KEY = "qz.quickExport";

export function quickExportLabel(): string {
  const p = readPrefSlot(QUICK_EXPORT_KEY);
  const format = p?.format === "last" ? p.last : p?.format;
  return "Quick export" + (format ? ` (${String(format).toUpperCase()})` : "");
}

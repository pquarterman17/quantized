// The format the next Quick export will use, for its button and menu row.
// Eager: it only reads the slot; lib/quickExportPrefs.ts owns it.

import { EXPORT_FORMATS, exportFormatFor, type ExportFormat } from "./exportPrefs";
import { readPrefSlot } from "./prefSlots";

export const QUICK_EXPORT_KEY = "qz.quickExport";

const known = (v: unknown): ExportFormat | null => (EXPORT_FORMATS.includes(v as ExportFormat) ? (v as ExportFormat) : null);

/** Null until the first Quick export has asked. */
export function quickExportFormat(): ExportFormat | null {
  const p = readPrefSlot(QUICK_EXPORT_KEY);
  if (p?.format !== "last") return known(p?.format);
  return known(p.last) ?? (exportFormatFor() as ExportFormat);
}

/** A command's or button's name for Quick export. */
export const quickExportLabel = (format = quickExportFormat()): string => (format ? `Quick export (${format.toUpperCase()})` : "Quick export");

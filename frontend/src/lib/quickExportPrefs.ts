// The "Quick export format" preference, and the format a figure export last used.

import { EXPORT_FORMATS, exportFormatFor, type ExportFormat } from "./exportPrefs";
import { definePrefSlot } from "./prefSlots";
import { QUICK_EXPORT_KEY } from "./quickExportFormat";

export interface QuickExportPrefs {
  /** "" = not asked yet. */
  format: "" | "last" | ExportFormat;
  /** The format of the last figure export, "" before the first. */
  last: "" | ExportFormat;
}

const known = (v: unknown): v is ExportFormat => EXPORT_FORMATS.includes(v as ExportFormat);

export const quickExportSlot = definePrefSlot<QuickExportPrefs>(QUICK_EXPORT_KEY, { format: "", last: "" }, (raw) => ({
  format: raw.format === "last" || known(raw.format) ? raw.format : "",
  last: known(raw.last) ? raw.last : "",
}));

/** Every figure export says which format it wrote ("Last used" follows it). */
export function noteFigureFormat(fmt: string): void {
  const p = quickExportSlot.load();
  if (known(fmt) && p.last !== fmt) quickExportSlot.save({ ...p, last: fmt });
}

/** The format the next Quick export writes; null until the first one has asked.
 *  "Last used" before any export is the Preferences default format. */
export function quickExportFormat(): ExportFormat | null {
  const { format, last } = quickExportSlot.load();
  if (format !== "last") return format || null;
  return last || (exportFormatFor() as ExportFormat);
}

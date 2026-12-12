// Pure helpers for the "Add to report" figure blocks of audit 2.4 (a map window, a saved-result chart):
// the source revision recorded at send time, the "Snapshot of ..." label and the base64 of a rendered PNG.
// Reached only from the lazy send modules (components/Stage/mapReportSend.ts,
// store/analysisResultReportFigure.ts), never the entry chunk.

import { canonicalJson } from "./canonicalJson";
import type { ReportFigureSource } from "./report";

/** 8 hex digits (FNV-1a over the canonical JSON) of whatever defines a figure's content: two states of
 *  one source compare equal exactly when the figure drawn from them would be the same. */
export function revisionOf(value: unknown): string {
  const text = canonicalJson(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** A numeric grid folded into one short hash (a map's gridded values). */
export function gridHash(grid: readonly (readonly (number | null)[])[]): string {
  let h = 0x811c9dc5;
  for (const row of grid) {
    for (const v of row) h = Math.imul(h ^ (v === null || !Number.isFinite(v) ? 0x7ff : Math.round(v * 1e6) | 0), 0x01000193);
    h = Math.imul(h ^ 0x0a, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/** "Snapshot of <name> at <time>": what a static block says it is. */
export function snapshotLabel(name: string, at: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `Snapshot of ${name} at ${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}:${p(at.getMinutes())}`;
}

/** The caption a block carries: the user's own, always saying it is a snapshot. */
export function snapshotCaption(typed: string, label: string): string {
  const c = typed.trim();
  return !c || c === label ? label : c.includes("Snapshot of") ? c : `${c} (${label.charAt(0).toLowerCase()}${label.slice(1)})`;
}

export function sourceRecord(
  kind: ReportFigureSource["kind"], id: string, name: string, revision: string, at: Date,
  settings: Record<string, unknown>, extra: Pick<ReportFigureSource, "datasetId" | "figureKey"> = {},
): ReportFigureSource {
  return { kind, id, name, ...extra, mode: "snapshot", revision, at: at.toISOString(), settings };
}

/** Base64 of a blob, chunked so a large PNG cannot overflow the call stack. */
export async function blobBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

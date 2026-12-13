// Does the saved result a chart snapshot was drawn from still read as it did? One rule, shared by the report panel
// (a result chart's preview picture) and the Figure Page (a result chart placed as a block), the same shape as the map
// snapshot rule of lib/pageBlock.ts `blockStatus`: the snapshot records a revision of its source when it is taken
// (`settings.resultRev`, written by store/analysisResultReportFigure.ts) and is compared on it later. FAILS CLOSED: a
// snapshot with no record reads "unchecked" and one whose result cannot be judged is never "current".
// Lazy only (the report viewer, the Figure Page, the send action); its FNV is a local copy for the same reason as
// `tableRevision` in lib/pageBlock.ts (a shared importer would become a chunk of its own).

import type { AnalysisResult } from "./analysisResult";
import { snapshotResultState } from "./analysisResultFreshness";
import { canonicalJson } from "./canonicalJson";
import type { Dataset } from "./types";

export type SnapshotStatus = "current" | "changed" | "gone" | "unchecked";

const revisions = new WeakMap<AnalysisResult, string>();

/** 8 hex digits of what a result's charts are drawn from: its tables and settings, and the source fingerprint it was
 *  computed on. A rerun, an edit of a table or a changed setting all move it. Cached per result object (a store edit
 *  replaces the object). */
export function resultRevision(result: AnalysisResult): string {
  const hit = revisions.get(result);
  if (hit) return hit;
  const text = canonicalJson({ fp: result.sourceFingerprint ?? null, stale: result.stale ?? false, parameters: result.parameters ?? null, tables: result.tables ?? null });
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  const out = (hash >>> 0).toString(16).padStart(8, "0");
  revisions.set(result, out);
  return out;
}

/** The revision a snapshot recorded in its source settings, or undefined (taken by a release that did not record one). */
export function recordedResultRev(settings: Record<string, unknown> | undefined): string | undefined {
  const rev = settings?.resultRev;
  return typeof rev === "string" && rev ? rev : undefined;
}

/** `gone`: the result was deleted or its source worksheet is gone; `changed`: it was rerun, edited, or its source data
 *  moved; `unchecked`: no record, or the source is only a preview (a lazy worksheet cannot be judged). */
export function resultSnapshotStatus(
  resultId: string, resultRev: string | undefined, datasets: readonly Dataset[], results: readonly AnalysisResult[],
): SnapshotStatus {
  if (!resultRev) return "unchecked";
  const result = results.find((r) => r.id === resultId);
  if (!result) return "gone";
  const state = snapshotResultState(result, datasets, results);
  if (state === "source-missing") return "gone";
  if (state === "pending") return "unchecked";
  if (state === "out-of-date") return "changed";
  return resultRevision(result) === resultRev ? "current" : "changed";
}

/** The line a stale or unchecked result-chart snapshot carries (empty when current). */
export const RESULT_SNAPSHOT_NOTE: Record<SnapshotStatus, string> = {
  current: "",
  changed: "Out of date: the saved result changed since this chart was taken. The chart stays as it was; add it again from the result to refresh it",
  gone: "Out of date: the saved result (or its worksheet) is gone. The chart stays as it was",
  unchecked: "Not checked against its saved result (taken by an earlier release, or the source worksheet is not fully loaded)",
};

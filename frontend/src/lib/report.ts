// Report sheets (#36) — the frontend half of the calc/report.py schema. A
// report is plain JSON (title + source refs + sections of typed blocks); the
// backend emits it (/api/report/emit), this module types + validates it, the
// store holds ReportEntry wrappers, and the viewer renders it. Pure (no React /
// store imports) so the sanitizers unit-test standalone, mirroring lib/dataset.

import { decodeLegacyWireRow, noteLegacyNulls, type LegacyNullTally } from "./legacyNullCells";

/** One fitted-parameter row (rendered as value ± error [unit]). */
export interface ReportParam {
  name: string;
  value: number | null;
  error?: number;
  unit?: string;
}

export type ReportCell = string | number | null;

/** G19 (provisional, owner to confirm): an OPT-IN link from a report block
 *  to the live object its content was pulled from, by stable id. Absent =
 *  a plain snapshot (the default, and every report saved before links
 *  existed). Table/params blocks link a saved analysis-result table; figure
 *  blocks link an editable figure. Read and validated only by the lazy
 *  lib/reportLinks.ts (a malformed link reads as no link), so the loader
 *  carries it through untouched. `pulled` (figures): the source fingerprint
 *  the block's embedded spec was built from. */
export type ReportBlockLink =
  | { kind: "result"; id: string; table: number; title?: string; name?: string }
  | { kind: "figure"; id: string; pulled: string; name?: string };

export interface ReportTextBlock {
  type: "text";
  text: string;
}
export interface ReportTableBlock {
  type: "table";
  columns: string[];
  rows: ReportCell[][];
  caption?: string;
  link?: ReportBlockLink;
}
export interface ReportParamsBlock {
  type: "params";
  params: ReportParam[];
  caption?: string;
  link?: ReportBlockLink;
}
/** Where an "Add to report" figure came from and what it was drawn with (audit 2.4 steps 1-2):
 *  a map window or one saved-result chart, the source's revision at send time and the rendering settings.
 *  A static SNAPSHOT: the block holds the picture (map) or a spec carrying its own data (result chart),
 *  never a live reference, so a later edit of the source leaves the report as it was and `revision` tells
 *  the two apart. Read only by the report viewer and tests; an older release carries the key through
 *  untouched on open + save (blocks are opaque to its sanitizer), so it is not gated. */
export interface ReportFigureSource {
  kind: "map" | "analysis-result";
  /** The map window id ("stage" for the classic Map tab) or the saved result id. */
  id: string;
  name: string;
  datasetId?: string | null;
  /** A result chart's draft key (`lib/statisticalResultFigures`). */
  figureKey?: string;
  mode: "snapshot";
  /** 8 hex digits of the source's state when the figure was sent (`lib/reportFigureSource.ts`). */
  revision: string;
  at: string;
  settings: Record<string, unknown>;
}
export interface ReportFigureBlock {
  type: "figure";
  name: string;
  source?: ReportFigureSource;
  image?: { mime: string; data: string };
  caption?: string;
  /** Why no preview picture was kept at send time (the render failed or was cancelled); the viewer's placeholder says it. */
  previewNote?: string;
  /** P3.6: the exact `POST /api/export/figure` body for this figure (built by
   *  `lib/figureSpecStage.buildStageFigureSpec`, the SAME builder "Export
   *  figure…" uses). `/api/report/export` renders it through that route's own
   *  renderer and embeds the result; a block without it is a reference-only
   *  figure (`[figure: …]`). Opaque here on purpose — the backend validates
   *  it, and a bad one degrades to a named placeholder + export warning. */
  spec?: Record<string, unknown>;
  link?: ReportBlockLink;
}
export type ReportBlock =
  | ReportTextBlock
  | ReportTableBlock
  | ReportParamsBlock
  | ReportFigureBlock;

export interface ReportSection {
  title: string;
  blocks: ReportBlock[];
}

export interface ReportSourceRef {
  kind: string;
  id: string;
  name?: string;
}

/** The #36 schema (mirrors calc/report.py's ReportSheet.to_dict()). */
export interface ReportSheet {
  title: string;
  sections: ReportSection[];
  source_refs?: ReportSourceRef[];
  created?: string | null;
  meta?: Record<string, unknown>;
}

/** A report living in the workspace library: named, optionally tied back to
 *  the dataset it was computed from (cleared if that dataset is removed). */
export interface ReportEntry {
  id: string;
  name: string;
  datasetId: string | null;
  report: ReportSheet;
}

// ── Structural validation (mirrors calc/report.validate_report) ────────────
const isCell = (v: unknown): v is ReportCell =>
  v === null || typeof v === "string" || typeof v === "number";

function isBlock(v: unknown): v is ReportBlock {
  if (typeof v !== "object" || v === null) return false;
  const b = v as Record<string, unknown>;
  switch (b.type) {
    case "text":
      return typeof b.text === "string";
    case "table":
      return (
        Array.isArray(b.columns) &&
        b.columns.every((c) => typeof c === "string") &&
        Array.isArray(b.rows) &&
        b.rows.every(
          (r) =>
            Array.isArray(r) &&
            r.length === (b.columns as unknown[]).length &&
            r.every(isCell),
        )
      );
    case "params":
      return (
        Array.isArray(b.params) &&
        b.params.every(
          (p) =>
            typeof p === "object" &&
            p !== null &&
            typeof (p as Record<string, unknown>).name === "string" &&
            isCell((p as Record<string, unknown>).value),
        )
      );
    case "figure":
      return typeof b.name === "string";
    default:
      return false;
  }
}

/** Structural check that `v` is a well-formed report sheet. */
export function isReportSheet(v: unknown): v is ReportSheet {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.title !== "string") return false;
  if (!Array.isArray(o.sections)) return false;
  return o.sections.every((sec) => {
    if (typeof sec !== "object" || sec === null) return false;
    const s = sec as Record<string, unknown>;
    return (
      typeof s.title === "string" &&
      Array.isArray(s.blocks) &&
      s.blocks.every(isBlock)
    );
  });
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** P3.6 migration guard: a figure block's `spec` (added after reports first
 *  persisted) must be a plain object. A malformed one is DROPPED — the block
 *  survives as a reference-only figure and `warn` names it — rather than
 *  failing `isReportSheet` and losing the whole report. Returns `report`
 *  itself (same identity) when nothing needed stripping; never mutates it. */
function stripBadFigureSpecs(report: unknown, warn: (block: string) => void): unknown {
  if (!isPlainObject(report) || !Array.isArray(report.sections)) return report;
  let changed = false;
  const sections = report.sections.map((sec: unknown) => {
    if (!isPlainObject(sec) || !Array.isArray(sec.blocks)) return sec;
    let secChanged = false;
    const blocks = sec.blocks.map((b: unknown) => {
      if (!isPlainObject(b) || b.type !== "figure" || !("spec" in b) || isPlainObject(b.spec)) return b;
      secChanged = true;
      warn(typeof b.name === "string" ? b.name : "?");
      const rest: Record<string, unknown> = { ...b };
      delete rest.spec;
      return rest;
    });
    if (!secChanged) return sec;
    changed = true;
    return { ...sec, blocks };
  });
  return changed ? { ...report, sections } : report;
}

/** Decode BUG-017's persisted numeric-cell sentinels inside an embedded
 *  figure spec's dataset. `workspaceSerialize.ts`'s `encodePersistedCells`
 *  replacer walks the WHOLE `.dwk` document on save, so a report figure
 *  block's detached `spec.dataset` gets the same NaN/±Infinity/-0 -> string
 *  sentinel treatment as any other DataStruct; this is the matching decode
 *  on reopen. `spec` stays opaque otherwise — only its `dataset` sub-object
 *  is inspected, and only when it looks like one at all (has a `dataset`
 *  key); a spec with none is left alone, no warning.
 *
 *  Finding #5 (P3.6 review round 2): `time` and `values` are decoded
 *  INDEPENDENTLY of `labels`/`units`/`metadata` now — the old code gated the
 *  whole decode on the WHOLE dataset's shape being valid, so a bad label or
 *  unit left "NaN"/"Infinity"/… sentinel STRINGS sitting in `time`/`values`
 *  with no warning at all (silently wrong plotted numbers). A malformed cell
 *  in `time`/`values` itself is still left as-is either way (never partially
 *  decoded — see `decodeWireRow`): a cell outside the WireCell contract is
 *  treated the SAME as before this fix — opaque, untouched, no warning —
 *  UNLESS at least one cell WAS a real
 *  sentinel string that got decoded (`changed` below): only THAT combination
 *  (something genuinely non-finite got fixed, but the dataset around it is
 *  still not a fully well-formed `DataStruct`) is the bug this finding
 *  targets, and only then does `warn` (naming this block) fire — nothing
 *  changes for a spec whose `dataset` field never carried a sentinel in the
 *  first place, matching this function's long-standing "opaque unless
 *  confidently ours" contract. Returns `block` itself when nothing needed
 *  decoding, preserving the identity contract `stripBadFigureSpecs`/
 *  `sanitizeReports` rely on. A legacy `null` cell (pre-PR #527 save) is read
 *  as NaN and counted into `legacyNulls` (the 2026-10-03 ruling in
 *  lib/legacyNullCells.ts), all-or-nothing per row like any other decode. */
export function decodeFigureSpec(
  block: ReportFigureBlock,
  warn: (block: string) => void,
  legacyNulls: LegacyNullTally,
): ReportFigureBlock {
  const spec = block.spec;
  const raw = spec?.dataset as Record<string, unknown> | undefined;
  if (!spec || !raw) return block;

  const time = decodeLegacyWireRow(raw.time, legacyNulls);
  let valuesOk = Array.isArray(raw.values);
  let valuesChanged = false;
  const values = valuesOk
    ? (raw.values as unknown[]).map((row) => {
        const r = decodeLegacyWireRow(row, legacyNulls);
        if (!r.ok) valuesOk = false;
        if (r.changed) valuesChanged = true;
        return r.value;
      })
    : raw.values;

  const changed = time.changed || valuesChanged;
  const ok =
    time.ok && valuesOk &&
    Array.isArray(raw.labels) && raw.labels.every((v) => typeof v === "string") &&
    Array.isArray(raw.units) && raw.units.every((v) => typeof v === "string") &&
    typeof raw.metadata === "object" && raw.metadata !== null;
  if (changed && !ok) warn(block.name);

  if (!changed) return block;
  return { ...block, spec: { ...spec, dataset: { ...raw, time: time.value, values } } };
}

/** Apply {@link decodeFigureSpec} to every figure block in `report`, naming
 *  `reportName` and the figure in `warnings` (the loader's migrationWarnings
 *  — the same sink `sanitizeReports` already uses for `stripBadFigureSpecs`)
 *  whenever one comes back malformed. Returns `report` itself when nothing
 *  changed, preserving the identity contract `stripBadFigureSpecs` already
 *  relies on (a report with no work to do round-trips through
 *  `sanitizeReports` as the SAME object). */
function decodeReportFigureSpecs(
  report: ReportSheet,
  reportName: string,
  legacyNulls: LegacyNullTally,
  warnings?: string[],
): ReportSheet {
  let changed = false;
  const sections = report.sections.map((section) => {
    let sectionChanged = false;
    const blocks = section.blocks.map((block) => {
      if (block.type !== "figure" || block.spec === undefined) return block;
      const decoded = decodeFigureSpec(block, (name) =>
        warnings?.push(`report "${reportName}": figure "${name}" has a malformed embedded dataset`),
        legacyNulls,
      );
      if (decoded !== block) sectionChanged = true;
      return decoded;
    });
    if (sectionChanged) changed = true;
    return sectionChanged ? { ...section, blocks } : section;
  });
  return changed ? { ...report, sections } : report;
}

/** Validate persisted report entries from a .dwk (drops malformed ones; clamps
 *  the dataset back-reference to ids that survived load, like Origin figures).
 *  A malformed figure `spec` is stripped, not fatal — see
 *  `stripBadFigureSpecs`; `warnings` (the loader's migrationWarnings) names
 *  each one so the user is told a figure lost its embedded render, and names
 *  each well-identified entry (string id + name) whose sheet was dropped;
 *  `legacyNulls` tallies legacy null cells read from figure specs. */
export function sanitizeReports(
  v: unknown,
  dsIds: ReadonlySet<string>,
  warnings?: string[],
  legacyNulls: LegacyNullTally = { cells: 0, names: [] },
): ReportEntry[] {
  if (!Array.isArray(v)) return [];
  const out: ReportEntry[] = [];
  for (const e of v) {
    const o = (e ?? {}) as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.name !== "string") {
      warnings?.push("a saved report entry could not be read and was dropped");
      continue;
    }
    // Strip warnings are held until the report is known to SURVIVE: a report
    // dropped below gets one "dropped" warning instead, never a claim that
    // one of its figures "is now a reference only" in a report that is gone.
    const stripped: string[] = [];
    const report = stripBadFigureSpecs(o.report, (block) => stripped.push(block));
    if (!isReportSheet(report)) {
      warnings?.push(`report "${o.name}" could not be read and was dropped`);
      continue;
    }
    for (const block of stripped) {
      warnings?.push(`report "${o.name}": figure "${block}" had an unreadable render spec and is now a reference only`);
    }
    const datasetId =
      typeof o.datasetId === "string" && dsIds.has(o.datasetId) ? o.datasetId : null;
    const nullsBefore = legacyNulls.cells;
    out.push({ id: o.id, name: o.name, datasetId, report: decodeReportFigureSpecs(report, o.name, legacyNulls, warnings) });
    noteLegacyNulls(legacyNulls, nullsBefore, `report "${o.name}"`);
  }
  return out;
}

// Lives in the leaf lib/reportRefs.ts (bundle diet slice 12) so the entry
// chunk reaches it without this module; re-exported for existing importers.
export { pruneReportRefs } from "./reportRefs";

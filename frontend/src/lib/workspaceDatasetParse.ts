// Per-dataset parse/validate for a loaded .dwk document — moved out of
// lib/workspace.ts verbatim (mechanical extraction, no behavior change) to
// fund headroom under that file's architecture.test.ts MODULE_PINS entry
// (598/600 before this move — see that pin's history comment). Two upcoming
// features each need a new persisted top-level list field there: `plotRecipes`
// (P1.3) and `savedRecodeMappings` (the deferral documented in
// store/recode.ts's SAVED MAPPINGS note, which names "the next slice that
// earns workspace.ts headroom" as the intended home). This extraction is
// that funding move, not either feature — see the callers for those.
//
// `parseWorkspaceDataset` is the exact body that used to live inline in
// `parseWorkspace`'s `o.datasets.map(...)` callback; `isWireDataStruct` and
// `parsePending` are its private helpers (the third, `isNumberArray`, became
// lib/nonFiniteCells' `isWireCellArray` under BUG-017). Nothing here
// depends on `parseWorkspace`'s surrounding scope — each dataset entry is
// validated independently from its raw JSON plus its own array index (used
// only for a stable fallback id/name and in error messages).

import { sanitizeDataStruct } from "./dataStructSanitize";
import { uniqueIds } from "./uniqueIds";
import { verifyMasks } from "./maskCheck";
import { beforeDates, inFileOrder } from "./bookFileOrder";
import { decodeDataStruct, isWireCellArray, type WireDataStruct } from "./nonFiniteCells";
import { noteLegacyNulls, readLegacyNullStruct, type LegacyNullTally } from "./legacyNullCells";
import { parseDatasetSource } from "./datasetSource";
import { sanitizeFilter } from "./datafilter";
import "./filterEngine"; // a project can hold conditions: the engine registers itself with the plot path (lib/filterEngineSlot.ts)
import { sanitizeColumnDesignations } from "./columnDesignationsSanitize";
import { sanitizeColumnProps } from "./columnProps";
import { sanitizeColumnFormulas } from "./columnFormulas";
import { CELL_FORMULAS_KEY } from "./rowSidecars";
import { sanitizeCellRules } from "./worksheetRulesModel";
import { sanitizeFrozenCols, sanitizeFrozenRows, sanitizeHiddenCols } from "./worksheetColumnViewSanitize";
import { sanitizeBindings } from "./errorRoles";
import { parseFitSpec } from "./fitSpecParse";
import { baseColumns } from "./formula";
import { sanitizePeakTable } from "./peakTable";
import { applyComputedColumnsExtras, reresolveDerivedFitsOnLoad, sanitizeDerived } from "./workspaceComputedColumns";
import { sanitizeExcluded } from "./rowstate";
import { sanitizeRowStyle } from "./rowStyle";
import type {
  BookSource,
  ChannelRole,
  ComputedColumn,
  CorrectionParams,
  Dataset,
  ModelingType,
} from "./types";

// BUG-017: the per-cell check is `isWireCellArray` (lib/nonFiniteCells.ts),
// which accepts a number OR exactly the four sentinel strings `"NaN"`,
// `"Infinity"`, `"-Infinity"` and `"-0"` — the values `JSON.stringify` cannot
// represent, and which `lib/workspaceSerialize.ts` now writes in that form.
// The check itself still refuses `null`. RULING 2026-10-03 (owner decision,
// reversing BUG-017's "a pre-fix null cell stays a rejection"): a legacy
// `null` CELL is read as NaN (missing) before the check, by
// lib/legacyNullCells.ts, and counted into ONE migration warning. Its
// NaN/±Infinity identity is unrecoverable, so "missing" is the honest reading.
// Refusal stays for structural corruption (see `parseWorkspaceDataset`).

/** Validate a persisted `Dataset.pending` (#38) — a stale/hand-edited value
 *  degrades to "not pending" (the dataset then just shows whatever rows its
 *  `data` happens to carry) rather than throwing. */
function parsePending(v: unknown): BookSource | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.bookId !== "string" || !o.bookId) return null;
  const rows = typeof o.rows === "number" && Number.isFinite(o.rows) ? o.rows : 0;
  const cols = typeof o.cols === "number" && Number.isFinite(o.cols) ? o.cols : 0;
  // `previewSampled` is carried through ONLY when the file actually states it, and
  // is NOT defaulted here. The fail-closed rule ("unknown means it may be a
  // sample") lives in exactly one place, `lib/rowSidecars.rowsAreSampled`, which
  // treats anything other than an explicit `false` as sampled. Writing a default
  // here too would be a SECOND copy of that rule — which is the mistake the shared
  // predicate exists to prevent, and the one the round-3 review caught between
  // `textColumns.ts` and `store/cellEdit.ts`. It also keeps a legacy `.dwk`
  // round-tripping byte-identically instead of gaining a field it never had.
  const common = {
    bookId: o.bookId,
    rows,
    cols,
    ...(typeof o.previewSampled === "boolean" ? { previewSampled: o.previewSampled } : {}),
  };
  if (o.kind === "path" && typeof o.path === "string" && o.path) {
    return { kind: "path", path: o.path, ...common };
  }
  if (o.kind === "upload" && typeof o.token === "string" && o.token) {
    return { kind: "upload", token: o.token, ...common };
  }
  return null;
}

/** Structural check that `v` is a SERIALIZED DataStruct (time/values/labels/
 *  units/metadata, cells in wire form) -- `cat_levels` is repaired separately
 *  by `sanitizeDataStruct`, not gated here. Callers pair it with
 *  `decodeDataStruct` (BUG-017) to recover the in-memory `DataStruct`. */
function isWireDataStruct(v: unknown): v is WireDataStruct {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    isWireCellArray(o.time) &&
    Array.isArray(o.values) &&
    o.values.every((row) => isWireCellArray(row)) &&
    Array.isArray(o.labels) &&
    o.labels.every((s) => typeof s === "string") &&
    Array.isArray(o.units) &&
    o.units.every((s) => typeof s === "string") &&
    typeof o.metadata === "object" &&
    o.metadata !== null
  );
}

/** Parse + validate one `.dwk` dataset entry (`o.datasets[i]`), throwing a
 *  clear error on anything malformed (not an object, or an invalid
 *  DataStruct) — `parseWorkspace` lets that error propagate to its own
 *  caller unchanged, same as when this was inline there.
 *
 *  `projectDir` (P1.7 PR 3) is the `.dwk`'s own directory, when the caller
 *  knows one — threaded straight through to `parseDatasetSource` so a
 *  packed project's `kind: "bundle"` sources can resolve; see that
 *  function's doc for what happens when it's absent.
 *
 *  WHY A MALFORMED ENTRY STILL TAKES THE WHOLE WORKSPACE DOWN (BUG-017's
 *  second ruling, decided 2026-09-16). The alternative — skip the bad
 *  dataset and report it through BUG-010's `migrationWarnings` toast — was
 *  considered and REJECTED: a skipped dataset is invisible in the library,
 *  and the user's very next "Save" would write the workspace WITHOUT it,
 *  making a recoverable file permanently lossy. Refusing to open is
 *  recoverable (the file on disk is untouched, and the error names the
 *  dataset); silently dropping a worksheet is not. BUG-017 made the
 *  NaN/±Infinity/-0 cell VALUES this app writes parse correctly, and since
 *  the 2026-10-03 ruling (header note) a pre-fix `null` cell opens too, read
 *  as missing with a migration warning. The throw remains reserved for
 *  genuinely malformed structure: hand-edited JSON, a truncated file, a
 *  non-sentinel string cell, a null row or null `time`/`values`, or an
 *  in-memory `undefined` cell.
 *
 *  `legacyNulls` tallies the legacy null cells read from `data`. `raw` (the
 *  same cells' base copy) is read the same way but not counted twice. */
export function parseWorkspaceDataset(
  d: unknown,
  i: number,
  projectDir?: string,
  legacyNulls: LegacyNullTally = { cells: 0, names: [] },
): Dataset {
  if (typeof d !== "object" || d === null) {
    throw new Error(`dataset ${i} is invalid`);
  }
  const dd = d as Record<string, unknown>;
  const nullsBefore = legacyNulls.cells;
  const data = readLegacyNullStruct(dd.data, legacyNulls);
  if (!isWireDataStruct(data)) {
    throw new Error(`dataset ${i} ("${String(dd.name ?? "")}") has an invalid data structure`);
  }
  const ds: Dataset = {
    id: typeof dd.id === "string" ? dd.id : `ws-${i}`,
    name: typeof dd.name === "string" ? dd.name : `dataset ${i + 1}`,
    data: sanitizeDataStruct(decodeDataStruct(data)),
  };
  noteLegacyNulls(legacyNulls, nullsBefore, `"${ds.name}"`);
  ds.data = verifyMasks(ds.data, `"${ds.name}"`, (legacyNulls.notes ??= []));
  if (dd.corrections && typeof dd.corrections === "object") {
    ds.corrections = dd.corrections as CorrectionParams;
  }
  if (
    dd.bgRef &&
    typeof dd.bgRef === "object" &&
    typeof (dd.bgRef as Record<string, unknown>).datasetId === "string"
  ) {
    ds.bgRef = dd.bgRef as { datasetId: string; interp: string };
  }
  if (typeof dd.notes === "string") ds.notes = dd.notes;
  if (Array.isArray(dd.tags)) {
    const tags = dd.tags.filter((t): t is string => typeof t === "string" && t.trim() !== "");
    if (tags.length) ds.tags = tags;
  }
  if (typeof dd.group === "string" && dd.group.trim()) ds.group = dd.group;
  if (Array.isArray(dd.formulas)) {
    const formulas = dd.formulas.filter(
      (f): f is ComputedColumn =>
        typeof f === "object" &&
        f !== null &&
        typeof (f as Record<string, unknown>).name === "string" &&
        typeof (f as Record<string, unknown>).expr === "string",
    );
    // P2.5: `derived` is re-typed (sanitizeDerived), never trusted as read.
    if (formulas.length)
      ds.formulas = formulas.map(({ derived, sheets, ranges, ...f }) => {
        const d = sanitizeDerived(derived);
        // sheet() and rng() links are re-typed too: { name, id | null } and nothing else.
        const retype = (bs: unknown) =>
          Array.isArray(bs)
            ? bs.flatMap((b: unknown) => {
                const r = b as Record<string, unknown> | null;
                return r && typeof r.name === "string" && (typeof r.id === "string" || r.id === null) ? [{ name: r.name, id: r.id }] : [];
              })
            : [];
        const [links, rangeLinks] = [retype(sheets), retype(ranges)];
        return { ...f, ...(d && { derived: d }), ...(links.length && { sheets: links }), ...(rangeLinks.length && { ranges: rangeLinks }) };
      });
  }
  // SILENT_STATE_CORRUPTION_PLAN #6 version-skew: `ds.formulas` is final as
  // of this point (the block above), so `Dataset.raw`'s always-base-only
  // contract (lib/types.ts's doc) can be enforced here -- a .dwk saved by
  // any build before #6 landed could carry `raw` under the OLD contract
  // (base + whatever computed columns were present at the dataset's FIRST
  // correction apply), which would otherwise make the next apply/reset run
  // `recomputeFromBaseOrEmpty` on an already-wide `raw` and append the
  // formulas a SECOND time (phantom duplicate columns) -- the same
  // corruption class #6 fixed for the live session, now reachable again
  // just by opening an old workspace. Strip the excess trailing columns
  // down to the expected base width when `raw` is too WIDE; a `raw`
  // that's already base-only (the common case) or narrower than expected
  // (nothing to invent) passes through untouched.
  const wireRaw = readLegacyNullStruct(dd.raw, { cells: 0 });
  if (isWireDataStruct(wireRaw)) {
    const raw = sanitizeDataStruct(decodeDataStruct(wireRaw));
    const expectedWidth = ds.data.labels.length - (ds.formulas?.length ?? 0);
    ds.raw = raw.labels.length > expectedWidth ? baseColumns(raw, raw.labels.length - expectedWidth) : raw;
  }
  applyComputedColumnsExtras(ds, dd); // PR K (K2/K5b) — lib/workspaceComputedColumns.ts
  // MAIN #33: error roles survive save/reapply, but are re-validated
  // against the CURRENT channel count — a template reapplied to a
  // differently-shaped source must not bind error bars to whatever column
  // now happens to sit at that index.
  const bindings = sanitizeBindings(dd.errorRoles, ds.data.labels.length);
  // O1: preserve a DELIBERATE empty array (raw `errorRoles: []` -- an Origin
  // book whose designations were checked and found to hold zero error
  // columns, lib/originBookRoles.ts) as `[]`, distinct from `undefined` for
  // a genuinely absent field. `sanitizeBindings` returns `[]` for BOTH that
  // case AND a non-empty raw array invalidated down to nothing (e.g. every
  // saved binding now points past the current, changed channel count) --
  // the second case is discarded stale data, not a deliberate "no errors",
  // so it must stay unset exactly like before this change, not get promoted
  // to `[]`. Checking the RAW shape (not just the sanitized result) tells
  // the two apart.
  const rawWasDeliberatelyEmpty = Array.isArray(dd.errorRoles) && dd.errorRoles.length === 0;
  if (bindings !== undefined && (bindings.length > 0 || rawWasDeliberatelyEmpty)) {
    ds.errorRoles = bindings;
  }
  if (typeof dd.importedAt === "string") ds.importedAt = dd.importedAt;
  if (dd.channelRoles && typeof dd.channelRoles === "object") {
    const roles: Record<number, ChannelRole> = {};
    for (const [k, v] of Object.entries(dd.channelRoles as Record<string, unknown>)) {
      if ((v === "label" || v === "ignore") && Number.isInteger(Number(k))) {
        roles[Number(k)] = v;
      }
    }
    if (Object.keys(roles).length) ds.channelRoles = roles;
  }
  if (dd.channelTypes && typeof dd.channelTypes === "object") {
    const types: Record<number, ModelingType> = {};
    for (const [k, v] of Object.entries(dd.channelTypes as Record<string, unknown>)) {
      if (
        (v === "continuous" || v === "ordinal" || v === "nominal") &&
        Number.isInteger(Number(k))
      ) {
        types[Number(k)] = v;
      }
    }
    if (Object.keys(types).length) ds.channelTypes = types;
  }
  // "Set As" designations: only known designations on in-range channels.
  const designations = sanitizeColumnDesignations(dd.columnDesignations, ds.data.labels.length);
  if (designations) ds.columnDesignations = designations;
  // Column comments + display formats: in-range keys, known formats only.
  const columnProps = sanitizeColumnProps(dd.columnProps, ds.data.labels.length);
  if (columnProps) ds.columnProps = columnProps;
  // Worksheet view: hidden columns and the frozen prefix, in range only.
  const hiddenCols = sanitizeHiddenCols(dd.hiddenCols, ds.data.labels.length);
  if (hiddenCols) ds.hiddenCols = hiddenCols;
  const frozenCols = sanitizeFrozenCols(dd.frozenCols, ds.data.labels.length);
  if (frozenCols) ds.frozenCols = frozenCols;
  const frozenRows = sanitizeFrozenRows(dd.frozenRows);
  if (frozenRows) ds.frozenRows = frozenRows;
  if (Array.isArray(dd.labelRows)) ds.labelRows = dd.labelRows.filter((k): k is string => typeof k === "string"); // validated again where it is read (lib/labelRowsView.ts)
  const colFormulas = sanitizeColumnFormulas(dd.colFormulas, ds.data.labels.length - (ds.formulas?.length ?? 0));
  if (colFormulas) ds.colFormulas = colFormulas;
  if (ds.data.metadata?.[CELL_FORMULAS_KEY]) ds.colFormulas ??= {}; // cell formulas (lib/cellFormulaRefs.ts; read defensively where they are used): `{}` is the marker the eager recalculation gates on
  const cellRules = sanitizeCellRules(dd.cellRules, ds.data.labels.length);
  if (cellRules) ds.cellRules = cellRules;
  if (dd.protectedSheet === true) ds.protectedSheet = true; // sheet protection (lib/sheetProtection.ts)
  // Row exclusions (#50): clamp to the loaded row count — a hand-edited or
  // stale .dwk could carry out-of-range indices.
  const excluded = sanitizeExcluded(dd.excludedRows, ds.data.time.length);
  if (excluded.length) ds.excludedRows = excluded;
  // Local data filter (#53): validate predicate columns against the channels.
  const filter = sanitizeFilter(dd.filter, ds.data.labels.length);
  if (filter.length) ds.filter = filter;
  if (filter.length && dd.filterHide === true) ds.filterHide = true; // "hide filtered rows on the plot" (lib/datafilter.ts): inert without a filter
  const rowStyle = sanitizeRowStyle(dd.rowStyle, ds.data.time.length); // G24
  if (rowStyle) ds.rowStyle = rowStyle;
  // Every recorded field, each validated on its own (lib/fitSpecParse.ts).
  const fitSpec = parseFitSpec(dd.fitSpec);
  if (fitSpec) ds.fitSpec = fitSpec;
  // Review finding 10: NOW that both `ds.formulas` (with its type-checked-
  // only fit snapshots) and `ds.fitSpec` are parsed, re-resolve every
  // snapshot against the ACTUAL loaded fit — a stale snapshot (saved before
  // the fit was redone or cleared) must not evaluate silently.
  reresolveDerivedFitsOnLoad(ds);
  // Durable fitted-peak table (audit P2.1). Additive-optional exactly like
  // `fitSpec` above: absent (every pre-P2.1 `.dwk`) means the dataset simply
  // has no peak table, and a malformed record degrades to that same "none"
  // rather than throwing — `sanitizePeakTable` owns every rule.
  const peakTable = sanitizePeakTable(dd.peakTable);
  if (peakTable) ds.peakTable = peakTable;
  // P2.2 slice 3: reflectivity fit history, kept verbatim; each record is
  // validated when the workshop reads it (reflFitRecord.ts's `decodeRecord`),
  // where a malformed one is skipped rather than failing the whole load.
  if (dd.reflFits) ds.reflFits = dd.reflFits as unknown[];
  // Lazy per-book reference (#38) — only ever present in an autosave
  // snapshot (a real "Save workspace" export always resolves it first);
  // validated the same defensive way as every other optional field here.
  const pending = parsePending(dd.pending);
  // F-590: a stub made before the channels stood in the sheet's order is read again in the file's order.
  // F-781: a stub from before date columns were converted is read in day numbers again.
  if (pending) ds.pending = { ...pending, ...(inFileOrder(ds.data) && { fileOrder: true }), ...(beforeDates(ds.data) && { rawDates: true }) };
  const source = parseDatasetSource(dd.source, projectDir);
  if (source) ds.source = source;
  // P1.7 box 5: see the serializer's matching comment in workspace.ts.
  if (typeof dd.versionOf === "string" && dd.versionOf) ds.versionOf = dd.versionOf;
  if (typeof dd.folderId === "string") ds.folderId = dd.folderId;
  // Raw parse only — reconcileWorkbookRefs (in parseWorkspace, after
  // folders/datasets are pruned) is the single place that decides whether
  // this survives, is repaired, or is replaced; see workspace.ts's
  // WORKSPACE_VERSION v4 comment.
  if (typeof dd.workbookId === "string" && dd.workbookId) ds.workbookId = dd.workbookId;
  if (typeof dd.order === "number" && Number.isFinite(dd.order)) ds.order = dd.order;
  return ds;
}

/** Every entry of `o.datasets`, with repeated ids re-keyed (`<id>~<n>`): every
 *  edit and delete is keyed by id, so two datasets sharing one would be changed
 *  and removed together. The first holder keeps the id, and with it the file's
 *  references. */
export function parseWorkspaceDatasets(
  list: readonly unknown[],
  projectDir: string | undefined,
  legacyNulls: LegacyNullTally,
): Dataset[] {
  const parsed = list.map((d, i) => parseWorkspaceDataset(d, i, projectDir, legacyNulls));
  const unique = uniqueIds(parsed);
  if (unique !== parsed) (legacyNulls.notes ??= []).push("Some datasets shared an id; the later ones were given new ids.");
  return unique;
}

// Where a matrix came from: the RECORD a "Map from this range" matrix keeps in `data.metadata.matrix_source`, how it is read back, and how
// it is resolved against the worksheet as it is NOW. Pure.
//
// The record names the exact source, not a view of it: the worksheet's id, the block's columns (each by position AND name) and its rows
// (each by the worksheet's own row identity token, `lib/fitRowIdentity`, the one Extract's row link uses). A token follows its row through
// a sort, an insert or a delete, so after any of those "Update from the worksheet" still reads the same rows, in the recorded order.
// A filter, a hidden row, an exclusion or a view sort changes no row identity and no cell, so none of them can move the block.
// A column that was renamed or deleted, a row that was deleted, or a worksheet that is gone is never replaced by a neighbour: the update
// refuses and says which. The record is read defensively (`readMatrixSource`): anything that is not well formed reads as "no source".

import { fitRowIdentities } from "./fitRowIdentity";
import type { AcrossSpec, DownSpec, LabelField, MatrixSpec } from "./matrixBuild";
import type { Dataset } from "./types";

export const MATRIX_SOURCE_KEY = "matrix_source";
/** More recorded rows than this and no source is kept (a token is about 15 bytes in the project file). */
export const MATRIX_SOURCE_ROW_CAP = 100_000;

export interface ColumnRef {
  /** Position when the record was made (-1 = the worksheet's X column). */
  i: number;
  name: string;
}

export interface MatrixSource {
  v: 1;
  /** The worksheet's id and its name when the record was made. */
  source: string;
  sourceName: string;
  cols: ColumnRef[];
  /** Row identity tokens, in the order the matrix takes the rows. */
  rowIds: string[];
  across: AcrossSpec;
  /** A column choice is kept as a `ColumnRef`, so a renamed column is noticed. */
  down: { kind: "column"; col: ColumnRef } | { kind: "range"; from: number; to: number } | { kind: "index" };
  transposed: boolean;
  /** `gridHash` of the matrix as built; the update compares a rebuild with it. */
  hash: string;
  /** X and Y were set by hand afterwards ("Set X and Y…"): an update keeps them while the size is unchanged. */
  axesByHand?: true;
}

const TOKEN = /^r1:[0-9a-z]{1,10}$/;
const FIELDS: readonly LabelField[] = ["name", "units", "comment"];
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function readColumnRef(v: unknown): ColumnRef | null {
  if (typeof v !== "object" || v === null) return null;
  const { i, name } = v as Record<string, unknown>;
  return Number.isInteger(i) && (i as number) >= -1 && typeof name === "string" ? { i: i as number, name } : null;
}

function readAcross(v: unknown): AcrossSpec | null {
  if (typeof v !== "object" || v === null) return null;
  const a = v as Record<string, unknown>;
  if (a.kind === "firstRow" || a.kind === "index") return { kind: a.kind };
  if (a.kind === "label" && FIELDS.includes(a.field as LabelField)) return { kind: "label", field: a.field as LabelField };
  if (a.kind === "range" && num(a.from) && num(a.to)) return { kind: "range", from: a.from, to: a.to };
  return null;
}

function readDown(v: unknown): MatrixSource["down"] | null {
  if (typeof v !== "object" || v === null) return null;
  const d = v as Record<string, unknown>;
  if (d.kind === "index") return { kind: "index" };
  if (d.kind === "range" && num(d.from) && num(d.to)) return { kind: "range", from: d.from, to: d.to };
  if (d.kind === "column") {
    const col = readColumnRef(d.col);
    return col ? { kind: "column", col } : null;
  }
  return null;
}

/** The record in `metadata`, or null when there is none or any part of it is malformed. */
export function readMatrixSource(metadata: Readonly<Record<string, unknown>> | undefined): MatrixSource | null {
  const raw = metadata?.[MATRIX_SOURCE_KEY];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || typeof r.source !== "string" || !r.source || typeof r.sourceName !== "string" || typeof r.hash !== "string") return null;
  if (!Array.isArray(r.cols) || r.cols.length === 0 || !Array.isArray(r.rowIds) || r.rowIds.length === 0 || r.rowIds.length > MATRIX_SOURCE_ROW_CAP) return null;
  const cols = r.cols.map(readColumnRef);
  if (cols.some((c) => c === null)) return null;
  if (!r.rowIds.every((t) => typeof t === "string" && TOKEN.test(t))) return null;
  const across = readAcross(r.across);
  const down = readDown(r.down);
  if (!across || !down || typeof r.transposed !== "boolean") return null;
  return {
    v: 1, source: r.source, sourceName: r.sourceName, cols: cols as ColumnRef[], rowIds: r.rowIds as string[], across, down,
    transposed: r.transposed, hash: r.hash, ...(r.axesByHand === true ? { axesByHand: true as const } : {}),
  };
}

/** The name the worksheet gives its X column (for the record of column -1). */
export const xColumnName = (d: Dataset): string => String(d.data.metadata["x_column_name"] ?? "X");

export const columnRef = (d: Dataset, col: number): ColumnRef => ({ i: col, name: col < 0 ? xColumnName(d) : (d.data.labels[col] ?? "") });

/** The column `ref` names NOW: the same position when it still carries the name, else the one column that does, else null. */
export function resolveColumn(d: Dataset, ref: ColumnRef): number | null {
  if (ref.i < 0) return -1; // the X column is always there
  if (d.data.labels[ref.i] === ref.name) return ref.i;
  const same = d.data.labels.flatMap((l, i) => (l === ref.name ? [i] : []));
  return same.length === 1 ? same[0]! : null;
}

export type SourceState =
  | { kind: "ok"; spec: MatrixSpec }
  | { kind: "gone" }
  | { kind: "loading" }
  | { kind: "broken"; reason: string };

/** The block the record names, in `source` as it is now, or why it can no longer be read exactly. */
export function resolveSource(rec: MatrixSource, source: Dataset | undefined): SourceState {
  if (!source) return { kind: "gone" };
  if (source.pending) return { kind: "loading" };
  const cols: number[] = [];
  for (const ref of rec.cols) {
    const c = resolveColumn(source, ref);
    if (c === null) return { kind: "broken", reason: `column “${ref.name}” was renamed or deleted in “${source.name}”` };
    cols.push(c);
  }
  if (new Set(cols).size !== cols.length) return { kind: "broken", reason: `two of the recorded columns are now the same column of “${source.name}”` };
  const byToken = new Map<string, number>();
  for (const [row, token] of fitRowIdentities(source.data.metadata, source.data.time.length) ?? []) byToken.set(token, row);
  const rows = rec.rowIds.map((t) => byToken.get(t));
  const lost = rows.filter((r) => r === undefined).length;
  if (lost > 0) return { kind: "broken", reason: `${lost.toLocaleString()} of the ${rows.length.toLocaleString()} recorded rows no longer exist in “${source.name}”` };
  let down: DownSpec;
  if (rec.down.kind === "column") {
    const c = resolveColumn(source, rec.down.col);
    if (c === null) return { kind: "broken", reason: `the Y column “${rec.down.col.name}” was renamed or deleted in “${source.name}”` };
    down = { kind: "column", col: c };
  } else {
    down = rec.down;
  }
  // `cols` are kept in the recorded order here: the matrix columns are the block's columns in the order they were recorded.
  return { kind: "ok", spec: { cols, rows: rows as number[], across: rec.across, down, transposed: rec.transposed } };
}

/** How a matrix stands against its source, for the line shown on the Map tab: null when it has no record. */
export type Standing = { kind: "current" | "changed" | "gone" | "loading" | "broken"; text: string };

export function describeStanding(rec: MatrixSource, source: Dataset | undefined, rebuiltHash: string | null): Standing {
  const s = resolveSource(rec, source);
  if (s.kind === "gone") return { kind: "gone", text: `The source worksheet “${rec.sourceName}” no longer exists. The matrix keeps its numbers; Update from the worksheet is not possible.` };
  if (s.kind === "loading") return { kind: "loading", text: `“${rec.sourceName}” is still loading; its numbers are not checked yet.` };
  if (s.kind === "broken") return { kind: "broken", text: `The source can no longer be read exactly: ${s.reason}. The matrix keeps its numbers.` };
  if (rebuiltHash === null) return { kind: "broken", text: `The source no longer gives a valid matrix. The matrix keeps its numbers.` };
  return rebuiltHash === rec.hash
    ? { kind: "current", text: `Same as “${rec.sourceName}” (a block of ${rec.rowIds.length.toLocaleString()} rows by ${rec.cols.length.toLocaleString()} columns).` }
    : { kind: "changed", text: `“${rec.sourceName}” changed since this matrix was made. Update from the worksheet to read it again.` };
}



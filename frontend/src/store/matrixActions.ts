// Matrix actions (plan item 58): a matrix from a worksheet range, "Update from the worksheet", X and Y limits, size, and the conversions to
// XYZ columns and to a worksheet block. LAZY: reached from the worksheet cell menu and the Map tab's menu through `import()`.
//
// A matrix is a native-grid map dataset (lib/matrixBuild.ts). One that was made from a worksheet range keeps `metadata.matrix_source`
// (lib/matrixSource.ts): the exact source, by worksheet id, column names and row identities. Every action here is ONE undo step, refuses
// with a reason in the status line instead of guessing, and writes nothing when it refuses.

import { blockSourceOf } from "../lib/matrixBlockSource";
import { installRowIdentities } from "../lib/fitRowIdentity";
import {
  buildGrid, gridDataStruct, gridHash, gridToBlock, gridToXyz, readGrid, resized, withLimits, xyzToGrid,
  type AcrossSpec, type DownSpec, type Grid,
} from "../lib/matrixBuild";
import {
  columnRef, MATRIX_SOURCE_KEY, MATRIX_SOURCE_ROW_CAP, readMatrixSource, resolveSource, type MatrixSource,
} from "../lib/matrixSource";
import { nextDatasetId } from "./idSeq";
import { resolvePendingEdit } from "./pendingEdit";
import { installSourceIdentities } from "./sourceRowLink";
import { bookOf, insertAfterBook, sheetRefusal } from "./sheetActions";
import { asOneEditStep } from "./undoStep";
import { useApp } from "./useApp";
import type { Dataset, DataStruct } from "../lib/types";
import { EXTENSION } from "../lib/nameTail";

const get = () => useApp.getState();

export { blockSourceOf };

const stem = (name: string): string => name.replace(EXTENSION, "");
const free = (base: string): string => {
  const taken = new Set(get().datasets.map((d) => d.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} (${i})`)) return `${base} (${i})`;
};
const refuse = (text: string): false => {
  get().setStatus(text, "danger");
  return false;
};
const plural = (n: number, w: string): string => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;

export interface MapFromRange {
  datasetId: string;
  /** Selected source rows and columns (-1 = X column); any order, they are sorted ascending. */
  rows: readonly number[];
  cols: readonly number[];
  across: AcrossSpec;
  down: DownSpec;
  transposed: boolean;
  /** Add the matrix as a sheet of THIS matrix's book instead of a book of its own. */
  intoBookOf?: string;
}

/** A matrix of the selected block. Returns the new dataset's id, or false (refused: the status says why; nothing was written). */
export function mapFromRange(req: MapFromRange): string | false {
  const ds = get().datasets.find((d) => d.id === req.datasetId);
  if (!ds) return refuse("Map from this range: the worksheet no longer exists");
  if (ds.pending) return refuse(`Map from this range: “${ds.name}” is still loading; try again in a moment`);
  const rows = [...new Set(req.rows)].sort((a, b) => a - b);
  const cols = [...new Set(req.cols)].sort((a, b) => a - b);
  if (rows.length > MATRIX_SOURCE_ROW_CAP) return refuse(`Map from this range: at most ${MATRIX_SOURCE_ROW_CAP.toLocaleString()} rows can be mapped`);
  const spec = { cols, rows, across: req.across, down: req.down, transposed: req.transposed };
  const built = buildGrid(blockSourceOf(ds), spec);
  if (!built.ok) return refuse(`Map from this range: ${built.reason}`);
  // The rows' identities: the matrix names them, so a sort, an insert or a delete of the worksheet does not move the block.
  const bound = installRowIdentities(ds.data.metadata, ds.data.time.length, rows);
  if (!bound) return refuse("Map from this range: a selected row is outside the worksheet");
  const record: MatrixSource = {
    v: 1, source: ds.id, sourceName: ds.name, cols: cols.map((c) => columnRef(ds, c)),
    rowIds: rows.map((r) => bound.ids.get(r)!), across: req.across,
    down: req.down.kind === "column" ? { kind: "column", col: columnRef(ds, req.down.col) } : req.down,
    transposed: req.transposed, hash: gridHash(built.grid),
  };
  const data = gridDataStruct(built.grid, { x: "X", y: "Y", z: cols.length === 1 ? blockSourceOf(ds).colName(cols[0]!) : "Z" }, { [MATRIX_SOURCE_KEY]: record, map_only: "matrix" });
  const into = req.intoBookOf ? get().datasets.find((d) => d.id === req.intoBookOf) : undefined;
  const why = into ? sheetRefusal(into) : null;
  if (why) return refuse(`Map from this range: can't add a sheet beside “${into!.name}”: ${why}`);
  const sheet: Dataset = { id: nextDatasetId(), name: free(`${stem(ds.name)} (matrix)`), data };
  asOneEditStep(get, "map from range", () => {
    if (into) {
      // a matrix that is alone gets a book of its own first (its Library row wraps it, as a new sheet's source would), then the new
      // matrix is a sheet of that book beside it; the tabs of the book show on the Map tab and on the worksheet
      const book = bookOf(into);
      sheet.workbookId = book.workbookId;
      useApp.setState(book.patch);
    }
    get().addDataset(sheet);
    if (into) useApp.setState((s) => ({ datasets: insertAfterBook(s.datasets.filter((d) => d.id !== sheet.id), sheet.workbookId!, sheet) }));
    installSourceIdentities(ds.id, bound.metadata);
    useApp.setState({ stageTab: "map" }); // the point of a matrix is to see it: open it on the Map tab even from the worksheet
  });
  get().setStatus(`Matrix “${sheet.name}”: ${plural(built.grid.x.length, "column")} by ${plural(built.grid.y.length, "row")} from “${ds.name}”${into ? `, a sheet of the same book as “${into.name}”` : ""}`);
  return sheet.id;
}

/** The matrix `id` rebuilt from its recorded source, or why that cannot be done. Pure over the store state. */
export function rebuildFromSource(id: string): { ok: true; grid: Grid; record: MatrixSource; data: DataStruct } | { ok: false; reason: string } {
  const s = get();
  const ds = s.datasets.find((d) => d.id === id);
  const rec = readMatrixSource(ds?.data.metadata);
  if (!ds || !rec) return { ok: false, reason: "this matrix has no recorded worksheet source" };
  const source = s.datasets.find((d) => d.id === rec.source);
  const state = resolveSource(rec, source);
  if (state.kind === "gone") return { ok: false, reason: `the source worksheet “${rec.sourceName}” no longer exists` };
  if (state.kind === "loading") return { ok: false, reason: `“${rec.sourceName}” is still loading; update again in a moment` };
  if (state.kind === "broken") return { ok: false, reason: state.reason };
  const built = buildGrid(blockSourceOf(source!), state.spec);
  if (!built.ok) return { ok: false, reason: `the source no longer gives a valid matrix: ${built.reason}` };
  let grid = built.grid;
  if (rec.axesByHand) {
    const mine = readGrid(ds.data);
    if (!mine || mine.x.length !== grid.x.length || mine.y.length !== grid.y.length) {
      return { ok: false, reason: `X and Y were set by hand for ${mine ? `${mine.x.length} by ${mine.y.length}` : "another size"} but the worksheet block is now ${grid.x.length} by ${grid.y.length}: set them again, or remove the hand-set axes by mapping the range again` };
    }
    grid = { ...grid, x: mine.x, y: mine.y };
  }
  const next: MatrixSource = { ...rec, hash: gridHash(built.grid) };
  const data = gridDataStruct(grid, { x: ds.data.labels[0] ?? "X", y: ds.data.labels[1] ?? "Y", z: ds.data.labels[2] ?? "Z" }, { ...ds.data.metadata, [MATRIX_SOURCE_KEY]: next });
  return { ok: true, grid, record: next, data: { ...data, units: ds.data.units } };
}

/** "Update from the worksheet": ONE undo step. Reads the recorded source only; says what it did, or why it could not. */
export function updateFromWorksheet(id: string): boolean {
  const s = get();
  const ds = s.datasets.find((d) => d.id === id);
  const r = rebuildFromSource(id);
  if (!ds || !r.ok) return refuse(`Update from the worksheet: ${r.ok ? "no such matrix" : r.reason}; the matrix is unchanged`);
  // A still-loading sheet has its `data` replaced when the fetch lands: wait for it, then update.
  if (resolvePendingEdit(get, ds, "updating the matrix", () => void updateFromWorksheet(id))) return true;
  const before = readGrid(ds.data);
  const same = before !== null && gridHash(before) === gridHash(r.grid) && readMatrixSource(ds.data.metadata)?.hash === r.record.hash;
  if (same) {
    s.setStatus(`“${ds.name}” already matches “${r.record.sourceName}”; nothing changed`);
    return true;
  }
  const cells = r.grid.x.length * r.grid.y.length;
  let changed = cells;
  if (before && before.x.length === r.grid.x.length && before.y.length === r.grid.y.length) {
    changed = 0;
    r.grid.z.forEach((row, j) => row.forEach((v, i) => { if (!Object.is(v, before.z[j]![i]!) && !(Number.isNaN(v) && Number.isNaN(before.z[j]![i]!))) changed++; }));
  }
  s.recordHistory("update matrix from worksheet");
  useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === id ? { ...d, data: r.data } : d)) }));
  get().setStatus(`Updated “${ds.name}” from “${r.record.sourceName}”: ${plural(r.grid.x.length, "column")} by ${plural(r.grid.y.length, "row")}, ${plural(changed, "cell")} of ${cells.toLocaleString()} changed`);
  return true;
}

const writeGrid = (ds: Dataset, grid: Grid, label: string, byHand: boolean): void => {
  if (resolvePendingEdit(get, ds, label, (fresh) => writeGrid(fresh, grid, label, byHand))) return;
  const rec = readMatrixSource(ds.data.metadata);
  const meta = { ...ds.data.metadata, ...(rec ? { [MATRIX_SOURCE_KEY]: { ...rec, ...(byHand ? { axesByHand: true as const } : {}) } } : {}) };
  const data = { ...gridDataStruct(grid, { x: ds.data.labels[0] ?? "X", y: ds.data.labels[1] ?? "Y", z: ds.data.labels[2] ?? "Z" }, meta), units: ds.data.units };
  get().recordHistory(label);
  useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === ds.id ? { ...d, data } : d)) }));
};

const matrixOf = (id: string, what: string): { ds: Dataset; grid: Grid } | false => {
  const ds = get().datasets.find((d) => d.id === id);
  const grid = ds && !ds.pending ? readGrid(ds.data) : null;
  if (!ds || !grid) return refuse(`${what}: this dataset is not a matrix (rows in a grid with a recorded size)`);
  return { ds, grid };
};

/** "Set X and Y…": the matrix's axes by their first and last values (equal spacing between); the cells do not move. */
export function setLimits(id: string, xr: readonly [number, number], yr: readonly [number, number]): boolean {
  const m = matrixOf(id, "Set X and Y");
  if (!m) return false;
  const g = withLimits(m.grid, xr, yr);
  if (!g.ok) return refuse(`Set X and Y: ${g.reason}`);
  writeGrid(m.ds, g.grid, "set matrix X and Y", true);
  get().setStatus(`“${m.ds.name}”: X ${xr[0]} to ${xr[1]}, Y ${yr[0]} to ${yr[1]}`);
  return true;
}

/** "Set size…": crop (drop the last columns and rows) or pad (missing cells, axes continue with their last step). */
export function setSize(id: string, nx: number, ny: number): boolean {
  const m = matrixOf(id, "Set size");
  if (!m) return false;
  const g = resized(m.grid, nx, ny);
  if (!g.ok) return refuse(`Set size: ${g.reason}`);
  writeGrid(m.ds, g.grid, "set matrix size", readMatrixSource(m.ds.data.metadata)?.axesByHand === true);
  get().setStatus(`“${m.ds.name}”: ${nx} columns by ${ny} rows (was ${m.grid.x.length} by ${m.grid.y.length})`);
  return true;
}

const openSheet = (id: string): void => useApp.setState({ worksheetId: id, selectedIds: [id], librarySelection: null, stageTab: "worksheet" });

/** "Convert to XYZ columns": a new plain worksheet, one row per cell in matrix order (a missing cell is a row with a missing Z). */
export function convertToXyz(id: string): string | false {
  const m = matrixOf(id, "Convert to XYZ columns");
  if (!m) return false;
  const l = m.ds.data.labels;
  const data = gridToXyz(m.grid, { x: l[0] ?? "X", y: l[1] ?? "Y", z: l[2] ?? "Z" });
  const sheet: Dataset = { id: nextDatasetId(), name: free(`${stem(m.ds.name)} (XYZ)`), data };
  asOneEditStep(get, "convert matrix to XYZ", () => get().addDataset(sheet));
  openSheet(sheet.id);
  get().setStatus(`“${sheet.name}”: ${plural(data.values.length, "row")} of X, Y, Z`);
  return sheet.id;
}

/** "Convert to a worksheet block": a new worksheet, Y down the X column, one column per matrix column named by its X value. */
export function convertToBlock(id: string): string | false {
  const m = matrixOf(id, "Convert to a worksheet block");
  if (!m) return false;
  const l = m.ds.data.labels;
  const data = gridToBlock(m.grid, l[1] ?? "Y", l[2] ?? "Z");
  const sheet: Dataset = { id: nextDatasetId(), name: free(`${stem(m.ds.name)} (block)`), data };
  asOneEditStep(get, "convert matrix to block", () => get().addDataset(sheet));
  openSheet(sheet.id);
  get().setStatus(`“${sheet.name}”: ${plural(m.grid.y.length, "row")} by ${plural(m.grid.x.length, "column")}; the column names are the X values`);
  return sheet.id;
}

/** XYZ columns of a worksheet to a matrix, exactly: every distinct X is a column, every distinct Y a row, a missing combination stays missing. */
export function xyzToMatrix(datasetId: string, xCol: number, yCol: number, zCol: number): string | false {
  const ds = get().datasets.find((d) => d.id === datasetId);
  if (!ds || ds.pending) return refuse("XYZ columns to a matrix: the worksheet is not loaded");
  if (new Set([xCol, yCol, zCol]).size !== 3) return refuse("XYZ columns to a matrix: pick three different columns");
  const src = blockSourceOf(ds);
  const col = (c: number): number[] => Array.from({ length: src.rowCount }, (_v, r) => src.cell(r, c));
  const g = xyzToGrid(col(xCol), col(yCol), col(zCol));
  if (!g.ok) return refuse(`XYZ columns to a matrix: ${g.reason}`);
  const data = gridDataStruct(g.grid, { x: src.colName(xCol), y: src.colName(yCol), z: src.colName(zCol) });
  const sheet: Dataset = { id: nextDatasetId(), name: free(`${stem(ds.name)} (matrix)`), data };
  asOneEditStep(get, "XYZ columns to matrix", () => {
    get().addDataset(sheet);
    useApp.setState({ stageTab: "map" });
  });
  get().setStatus(`Matrix “${sheet.name}”: ${plural(g.grid.x.length, "column")} by ${plural(g.grid.y.length, "row")}${g.skipped ? `; ${plural(g.skipped, "row")} without a number for X or Y left out` : ""}`);
  return sheet.id;
}

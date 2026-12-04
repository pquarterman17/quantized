// One definition of "the worksheet as a table" for everything that takes the
// sheet OUT of the app: the ⧉ Copy button (TSV on the clipboard) and
// "Export worksheet…" (CSV / TSV / Excel, io/table_export.py).
//
// Worksheet audit #6/#8: Copy and the consolidated CSV dropped text columns,
// a date X went out as epoch seconds, and the only full-sheet file had no
// units row. Here every column the grid holds is a table column — the X, each
// value channel and each text column — in the FILE's column order
// (`metadata.all_column_names`, which the importers record) rather than
// "numbers first, text after"; a date X is a date; a categorical channel
// writes its level names. Copy and Export read the same columns, so the
// clipboard and the file cannot disagree.

import type { TableColumnKind, TableColumnWire } from "../../../lib/api/worksheetExport";
import { categoricalLevels } from "../../../lib/categorical";
import { cellTextAt, columnTypeOf } from "../../../lib/cellText";
import { maskedValue } from "../../../lib/cellMask";
import { isCodeCell } from "../../../lib/missingCodes";
import { columnMetaAt } from "../../../lib/columnmeta";
import { originTextAnchors } from "../../../lib/originColumnOrder";
import { clipboardCellText } from "../../../lib/clipboardGrid";
import type { TextColumn } from "../../../lib/originTextColumns";
import type { Dataset } from "../../../lib/types";
import { columnTimeKind } from "../../../lib/columnKind";
import { AUTO, type ColumnTime, formatTimeCell } from "../../../lib/columnTime";
import { gridFormatters } from "./cellFormat";
import { worksheetTextColumns } from "./textColumns";

/** One column of the table: what to call it and where its cells come from. */
export interface TableColumnPlan {
  name: string;
  unit: string;
  /** The Comments cell (the user's own, else the book's), line breaks kept. */
  comment?: string;
  kind: TableColumnKind;
  /** A date, time, month or weekday column's kind and pattern (lib/columnKind.ts). */
  time?: ColumnTime;
  /** -1 = the X column, >= 0 a value channel; absent for a text column. */
  channel?: number;
  /** A text column's cells (one per row). */
  text?: readonly string[];
  /** A text column of an Origin sheet: the channel it follows (-1: right after X), see `textColumnAnchors`. */
  anchor?: number;
}

const UNIT_SUFFIX = /\s*[([][^)\]]*[)\]]\s*$/;

/** A header as the importers split it: "Temp (K)" and "Temp" name one column. */
function bare(name: string): string {
  return name.replace(UNIT_SUFFIX, "").trim();
}

/** The Comments cell of column `col` (-1 is X): what the header editor shows, as `{ comment }` or nothing. */
function commentOf(ds: Dataset, col: number): { comment?: string } {
  const meta = ds.data.metadata ?? {};
  const book = col >= 0 ? columnMetaAt(ds.data, col)?.comment : undefined;
  const all = meta["column_comments"] as Record<string, unknown> | undefined;
  const x = col < 0 && all ? all[String(Array.isArray(meta["origin_column_names"]) ? meta["x_column_name"] ?? "" : "A")] : undefined;
  const text = ds.columnProps?.[col]?.comment ?? book ?? (typeof x === "string" ? x : "");
  return text ? { comment: text } : {};
}

/** The wire kind of a column: a date is `datetime` and a time of day `time` (real Excel cells, in the pattern); a month or
 *  weekday written as a name is text, and as a number a number. */
function timeColumn(ct: ColumnTime | null): { kind: TableColumnKind; time?: ColumnTime } {
  if (!ct) return { kind: "number" };
  const named = (ct.kind === "month" || ct.kind === "weekday") && ct.pattern !== "number";
  return { kind: named ? "text" : ct.kind === "date" ? "datetime" : ct.kind === "time" ? "time" : "number", time: ct };
}

/** Every column of `ds` in worksheet order. `skipDisregard`: leave out the
 *  channels the user Set As "Disregard" (Origin's "not data" designation). */
export function worksheetTableColumns(ds: Dataset, skipDisregard = false): TableColumnPlan[] {
  const { labels, units, metadata } = ds.data;
  const texts = worksheetTextColumns(ds.data, ds.pending);
  const anchors = Array.isArray(metadata?.["origin_column_names"]) ? textColumnAnchors(ds.data, texts) : [];
  const cols: TableColumnPlan[] = [
    {
      name: String(metadata?.["x_column_long"] || metadata?.["x_column_name"] || "x"),
      unit: String(metadata?.["x_column_unit"] ?? ""),
      ...commentOf(ds, -1),
      ...timeColumn(columnTimeKind(ds, -1)),
      channel: -1,
    },
    ...labels.flatMap((label, c): TableColumnPlan[] =>
      skipDisregard && ds.columnDesignations?.[c] === "disregard"
        ? []
        : [{ name: label, unit: units[c] ?? "", ...commentOf(ds, c), ...(categoricalLevels(ds.data, c) || columnTypeOf(ds, c) !== "number" ? { kind: "text" as const } : timeColumn(columnTimeKind(ds, c))), channel: c }],
    ),
    ...texts.map((t, i): TableColumnPlan => ({
      name: t.longName ?? t.shortName,
      unit: t.unit ?? "",
      kind: "text",
      text: t.rows,
      ...(anchors[i] !== undefined ? { anchor: anchors[i] } : {}),
    })),
  ];
  return placeByAnchor(inFileOrder(cols, metadata?.["all_column_names"], metadata?.["origin_column_names"]), labels.length);
}

/** An Origin sheet's text columns where the grid shows them (F-570): X, the text columns that follow it, then
 *  each channel followed by the text columns anchored to it. A channel left out (Disregard) still carries
 *  its text columns. Identity when no text column carries an anchor, so a file keeps its own order. */
function placeByAnchor(cols: TableColumnPlan[], channelCount: number): TableColumnPlan[] {
  if (!cols.some((c) => c.text && c.anchor !== undefined)) return cols;
  const after = (a: number) => cols.filter((c) => c.text && c.anchor === a);
  const out = [...cols.filter((c) => c.channel === -1), ...after(-1)];
  for (let ch = 0; ch < channelCount; ch++) out.push(...cols.filter((c) => c.channel === ch), ...after(ch));
  return out;
}

/** Each of `names`' position within the file's own column list `allNames`
 *  (bare-matched, each occurrence consumed left to right so a repeated bare
 *  name resolves to successive file occurrences); a name with no match gets
 *  a synthetic position just after the previous one — shared by `inFileOrder`
 *  (Copy/Export) and `textColumnAnchors` (the grid) so both can never agree
 *  to disagree about a file's column order. */
function matchFilePositions(names: readonly string[], allNames: readonly string[]): number[] {
  const free = new Map<string, number[]>();
  allNames.forEach((n, i) => {
    const key = bare(String(n));
    free.set(key, [...(free.get(key) ?? []), i]);
  });
  let last = -1;
  return names.map((name) => {
    const slots = free.get(bare(name));
    const pos = slots?.shift();
    last = pos ?? last + 1e-3; // unknown: just after the previous column
    return last;
  });
}

/** `cols` reordered to the file's own column order when the importer recorded
 *  it; a column the file did not have (a formula column) keeps its place
 *  after the one before it. Stable, and the identity without a record. */
function inFileOrder(cols: TableColumnPlan[], allNames: unknown, originNames: unknown): TableColumnPlan[] {
  if (!Array.isArray(allNames) || Array.isArray(originNames)) return cols; // Origin books keep their own order
  const positions = matchFilePositions(cols.map((c) => c.name), allNames.map(String));
  return cols
    .map((col, k) => ({ col, pos: positions[k], k }))
    .sort((a, b) => a.pos - b.pos || a.k - b.k)
    .map((e) => e.col);
}

/** Which channel each of `textCols` (in order) displays immediately after in
 *  the file's own column order — -1 meaning before every channel (right
 *  after the pinned x column). Worksheet audit follow-up: the grid used to
 *  always show every text column after every numeric one; this is what lets
 *  it match Copy/Export's file order instead, without touching how the
 *  channels themselves are stored or indexed. Shares `matchFilePositions`
 *  (and its tie-break order: x, then channels, then text, same as
 *  `inFileOrder`'s own `cols` traversal) with Copy/Export, so the two can
 *  never drift apart. An Origin project, or a file with no recorded column
 *  list, anchors every text column after the LAST channel — today's
 *  always-trailing layout, unchanged. */
export function textColumnAnchors(data: Dataset["data"], textCols: readonly TextColumn[]): number[] {
  if (textCols.length === 0) return [];
  const allNames = data.metadata?.["all_column_names"];
  const originNames = data.metadata?.["origin_column_names"];
  const lastChannel = data.labels.length - 1;
  if (Array.isArray(originNames)) {
    // An Origin sheet: its recorded order (F-570), else every text column after the last channel.
    return originTextAnchors(data.metadata, textCols.map((t) => t.shortName), data.labels.length) ?? textCols.map(() => lastChannel);
  }
  if (!Array.isArray(allNames)) return textCols.map(() => lastChannel);

  const xName = String(data.metadata?.["x_column_long"] || data.metadata?.["x_column_name"] || "x");
  const names = [xName, ...data.labels, ...textCols.map((t) => t.longName ?? t.shortName)];
  const positions = matchFilePositions(names, allNames.map(String));
  const order = names
    .map((_, k) => k)
    .sort((a, b) => positions[a] - positions[b] || a - b);

  const channelCount = data.labels.length;
  const anchors = new Array<number>(textCols.length);
  let lastSeenChannel = -1;
  for (const k of order) {
    if (k >= 1 && k <= channelCount) lastSeenChannel = k - 1; // a channel (k=1..channelCount -> channel 0..N-1)
    else if (k > channelCount) anchors[k - channelCount - 1] = lastSeenChannel; // a text column
  }
  return anchors;
}

/** Row `r`'s cell in column `col`, for a file: numbers as numbers, a date as
 *  epoch seconds (the writer formats it), text as text, blank as null. */
function fileCell(ds: Dataset, col: TableColumnPlan, r: number, leaveOutMasked = false): number | string | null {
  if (col.text) return col.text[r] ?? "";
  const ch = col.channel ?? -1;
  // A masked cell is blank in the data (lib/cellMask.ts); Copy and Export write the number it hides unless the
  // export was asked to leave masked rows out, which leaves the masked cells of the other rows out with them.
  const text = ch >= 0 ? cellTextAt(ds.data, r, ch) : undefined;
  if (text !== undefined) return text; // a cell of a Text or Text and numbers column
  const hidden = ch < 0 || leaveOutMasked || isCodeCell(ds, r, ch) ? undefined : maskedValue(ds.data, r, ch); // a code cell is missing in a file: blank
  const v = ch < 0 ? ds.data.time[r] : hidden ?? ds.data.values[r]?.[ch];
  const levels = ch >= 0 ? categoricalLevels(ds.data, ch) : null;
  if (levels) return clipboardCellText(v, levels);
  if (col.kind === "text" && col.time) return v != null && Number.isFinite(v) ? formatTimeCell(v, col.time) : null; // a month or weekday by name
  return v != null && Number.isFinite(v) ? v : null;
}

/** The export wire columns for `rows` (source row indices, in order). */
export function worksheetTableWire(ds: Dataset, rows: readonly number[], skipDisregard = false, comments = false, leaveOutMasked = false): TableColumnWire[] {
  return worksheetTableColumns(ds, skipDisregard).map((col) => ({
    name: col.name,
    unit: col.unit,
    ...(comments && col.comment ? { comment: col.comment } : {}),
    kind: col.kind,
    ...(col.time && col.time.pattern !== AUTO && (col.kind === "datetime" || col.kind === "time") ? { pattern: col.time.pattern } : {}),
    cells: rows.map((r) => fileCell(ds, col, r, leaveOutMasked)),
  }));
}

/** What Copy puts on the clipboard for `rows`: a header of one "Name (unit)"
 *  cell per column — what Excel and Origin take as a header row, and what our
 *  paste reads units back from — and each row as the grid shows it (level
 *  names, a date X as a date, blank for missing). Columns are planned once. */
export function worksheetTsvTable(ds: Dataset, rows: readonly number[]): { headers: string[]; data: string[][] } {
  const cols = worksheetTableColumns(ds);
  const fmtOf = gridFormatters(ds.data.time, ds.data.values, ds.columnProps, (c) => columnTimeKind(ds, c));
  return {
    headers: cols.map((c) => (c.unit ? `${c.name} (${c.unit})` : c.name)),
    data: rows.map((r) =>
      cols.map((col) => {
        const v = fileCell(ds, col, r);
        if (col.time && col.channel !== undefined) return typeof v === "number" ? fmtOf(col.channel)(v) : (v ?? ""); // as the grid shows it
        return typeof v === "number" ? clipboardCellText(v) : (v ?? "");
      }),
    ),
  };
}

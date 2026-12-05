// The worksheet's LABEL ROWS: the lines under a column's name that describe the column (long name, units, comments,
// each user parameter, and later kinds such as a sampling interval or a kept formula). Which of them a sheet shows, and
// in which order, is the sheet's own view (`Dataset.labelRows`); the grid header and the CSV / TSV / Excel export read
// the same list through `shownLabelRows`.
//
// ONE ENTRY PER KIND: a new kind of row is one object in `KINDS` below (its key prefix, its label, where it is drawn,
// its cells). Nothing else in the grid, the menu or the export names a kind.
//
// STORAGE: `Dataset.labelRows` is the ordered list of the keys that are SHOWN. Absent = the default view, which is
// exactly what the header showed before the list existed (name, unit in the role line, the comment and each parameter
// only when a column has a value). A list is validated when it is READ (`shownLabelRows`): an unknown key, a parameter
// that no longer exists and a repeat are dropped, so a hand-edited file cannot break the header. The list holds names
// of kinds, never column numbers, so a column insert, delete or move needs no remap.

import { keptFormulaText } from "./columnFormulas";
import { columnMetaAt } from "./columnmeta";
import { userParamRows, userParamValue } from "./userParams";
import type { Dataset } from "./types";

declare module "./types" {
  interface Dataset {
    /** The label rows this sheet shows, in order (keys of `lib/labelRowsView.ts`); absent = the default view. View only. */
    labelRows?: string[];
  }
}

/** Where a row is drawn: the title line, the role line (beside the letter) or a line of its own under them. */
export type LabelPlacement = "title" | "role" | "line";

export interface LabelRow {
  /** The row's identity in `Dataset.labelRows`. */
  key: string;
  /** What the menu and the export call it. */
  name: string;
  placement: LabelPlacement;
  /** The text of value column `col` (-1 is X); "" when it has none. */
  text: (col: number) => string;
  /** How a value is edited in place; absent = only the header editor edits it. */
  edit?: { kind: "comment" } | { kind: "param"; name: string };
  /** The row is a picture, not text (the sparkline): it is drawn in every column even where no cell has text, and no export writes it. */
  drawn?: boolean;
  /** Shown in the default view and in a list that was never customised (default true). */
  byDefault: boolean;
}

/** The pieces of a sheet a row reads; the header passes the X column's own name and unit. */
export type LabelSource = Pick<Dataset, "data" | "columnProps"> & Partial<Pick<Dataset, "colFormulas">>;

interface Kind {
  /** The row key; a kind with several rows (parameters) owns the prefix `key + ":"`. */
  key: string;
  rows: (ds: LabelSource) => LabelRow[];
}

const KINDS: readonly Kind[] = [
  { key: "longName", rows: (ds) => [{ key: "longName", name: "Long name", placement: "title", byDefault: true, text: (c) => (c < 0 ? "" : (ds.data.labels[c] ?? "")) }] },
  { key: "units", rows: (ds) => [{ key: "units", name: "Units", placement: "role", byDefault: true, text: (c) => (c < 0 ? "" : (ds.data.units[c] ?? "")) }] },
  {
    // A data column's kept formula (lib/columnFormulas.ts), as the header's Comments row shows it in the default view. Only a sheet
    // that has one offers the row.
    key: "fx",
    rows: (ds) => (ds.colFormulas && Object.keys(ds.colFormulas).length ? [{ key: "fx", name: "F(x)", placement: "line" as const, byDefault: true, text: (c: number) => (ds.colFormulas?.[c] ? keptFormulaText(ds.colFormulas[c]) : "") }] : []),
  },
  {
    key: "comments",
    rows: (ds) => [{
      key: "comments", name: "Comments", placement: "line", byDefault: true, edit: { kind: "comment" },
      text: (c) => ds.columnProps?.[c]?.comment ?? (c >= 0 ? columnMetaAt(ds.data, c)?.comment : undefined) ?? "",
    }],
  },
  {
    key: "param",
    rows: (ds) => {
      const params = userParamRows(ds.data);
      return params.map((p) => ({
        key: `param:${p.name}`, name: p.name, placement: "line" as const, byDefault: true, edit: { kind: "param" as const, name: p.name },
        text: (c: number) => (c < 0 ? "" : userParamValue(params, p.name, c)),
      }));
    },
  },
  // The sparkline is drawn, not read as text: its cell is the canvas of components/Stage/worksheet/SparkLine.tsx (lib/sparkline.ts).
  { key: "spark", rows: () => [{ key: "spark", name: "Sparkline", placement: "line", byDefault: false, drawn: true, text: () => "" }] },
];

/** Every row the sheet can show, in the default order. */
export function availableLabelRows(ds: LabelSource): LabelRow[] {
  return KINDS.flatMap((k) => k.rows(ds));
}

/** Most rows one list may hold (a file is read, never trusted). */
const MAX_ROWS = 200;

/** The rows the sheet shows, in order. `custom` is false for the default view (rows then appear only where a column has a value). */
export function shownLabelRows(ds: LabelSource & Pick<Dataset, "labelRows">): { custom: boolean; rows: LabelRow[] } {
  const all = availableLabelRows(ds);
  const saved = ds.labelRows;
  if (!Array.isArray(saved)) return { custom: false, rows: all.filter((r) => r.byDefault) };
  const byKey = new Map(all.map((r) => [r.key, r]));
  const rows: LabelRow[] = [];
  for (const k of saved.slice(0, MAX_ROWS)) {
    const r = typeof k === "string" ? byKey.get(k) : undefined;
    if (r && !rows.includes(r)) rows.push(r);
  }
  return { custom: true, rows };
}

/** The keys of the default view, to start a customised list from. */
export const defaultLabelKeys = (ds: LabelSource): string[] => availableLabelRows(ds).filter((r) => r.byDefault).map((r) => r.key);

/** In a customised view a row that is empty in every column takes no room (as in the default view); the others are drawn in
 *  every column, so the rows line up across the sheet. */
export function drawnLabelRows(ds: LabelSource & Pick<Dataset, "labelRows">, cols: readonly number[]): { custom: boolean; rows: LabelRow[] } {
  const shown = shownLabelRows(ds);
  if (!shown.custom) return shown;
  return { custom: true, rows: shown.rows.filter((r) => r.placement !== "line" || r.drawn === true || cols.some((c) => r.text(c).trim() !== "")) };
}


// The worksheet's small parameter dialogs — Sort Worksheet (up to three
// keys), the column display format, Fill Column With and Set Row Count (gap
// audit 4, G12). Each one asks through the shared ParamDialog and applies
// through the store, one undo step. Set Column Values has its own dialog
// (./SetColumnValuesDialog.tsx).

import { channelLetter } from "../../../lib/formula";
import { NUMBER_FORMAT_KINDS, NUMBER_FORMAT_LABELS, formatNumber, type NumberFormat } from "../../../lib/columnProps";
import { formatCellNumber, parseNumberPattern } from "../../../lib/numberFormatCustom";
import type { TextColumn } from "../../../lib/originTextColumns";
import type { Dataset } from "../../../lib/types";
import { noteDialog } from "../../../lib/dialogReopen";
import { sortWorksheetRowsBy, type SortSpec } from "../../../store/sortRows";
import type { FillSpec } from "../../../lib/fillSeries";
import { sidecarRowCount } from "../../../lib/rowSidecars";
import { withResolved } from "../../../store/pendingEdit";
import { useApp } from "../../../store/useApp";
import { setColumnFormat } from "../../../store/worksheetColumns";
import { setColumnWidths } from "../../../store/worksheetColumnView";
import { DEFAULT_COL_WIDTH, MAX_COL_WIDTH, MIN_COL_WIDTH } from "../../../lib/gridwindow";
import { fillColumns, setRowCount } from "../../../store/worksheetFill";
import { askParams, type ParamValues } from "../../overlays/ParamDialog";

const NONE = "(none)";
const DIRS = ["Ascending", "Descending"];

/** Sort Worksheet: pick up to three keys, each ascending or descending. */
export async function sortWorksheetDialog(ds: Dataset, xName: string, textCols: readonly TextColumn[]): Promise<void> {
  const keys: { label: string; col: SortSpec["col"] }[] = [
    { label: `X — ${xName}`, col: -1 },
    ...ds.data.labels.map((l, c) => ({ label: `${channelLetter(c)} — ${l}`, col: c })),
    ...textCols.map((t) => ({ label: `text — ${t.longName ?? t.shortName}`, col: t.shortName })),
  ];
  const options = keys.map((k) => k.label);
  const p = await askParams(
    "Sort worksheet",
    [
      { key: "k1", label: "Sort by", type: "select", options, default: options[0] },
      { key: "d1", label: "Order", type: "select", options: DIRS, default: DIRS[0] },
      { key: "k2", label: "Then by", type: "select", options: [NONE, ...options], default: NONE },
      { key: "d2", label: "Then order", type: "select", options: DIRS, default: DIRS[0] },
      { key: "k3", label: "Then by (third key)", type: "select", options: [NONE, ...options], default: NONE },
      { key: "d3", label: "Third key order", type: "select", options: DIRS, default: DIRS[0] },
    ],
    { confirmLabel: "Sort", message: "Every row moves, all columns together; blanks go last. Undo restores the order." },
  );
  if (!p) return;
  const specs: SortSpec[] = [];
  for (const i of [1, 2, 3]) {
    const key = keys.find((k) => k.label === p[`k${i}`]);
    if (key && !specs.some((s) => s.col === key.col)) specs.push({ col: key.col, dir: p[`d${i}`] === DIRS[1] ? -1 : 1 });
  }
  sortWorksheetRowsBy(ds.id, specs);
}

/** The display format of `cols` (Auto clears it). The dialog shows a live sample: the first number of the first column. */
export async function numberFormatDialog(ds: Dataset, cols: readonly number[]): Promise<void> {
  noteDialog("Number format", ds, cols, numberFormatDialog);
  const current = ds.columnProps?.[cols[0]]?.format;
  const kinds = ["auto", ...NUMBER_FORMAT_KINDS] as const;
  const options = kinds.map((k) => NUMBER_FORMAT_LABELS[k]);
  const first = cols[0] < 0 ? ds.data.time : ds.data.values.map((row) => row[cols[0]]);
  const sample = first.find((v) => Number.isFinite(v)) ?? 1234.5678;
  const read = (p: ParamValues): NumberFormat | null => {
    const kind = kinds[Math.max(0, options.indexOf(String(p.kind)))];
    if (kind === "auto") return null;
    return {
      kind,
      digits: Number(p.digits),
      ...(p.thousands === true && (kind === "decimal" || kind === "percent") ? { thousands: true } : {}),
      ...(kind === "custom" ? { pattern: String(p.pattern).trim() } : {}),
    };
  };
  const show = (p: ParamValues): string => {
    const f = read(p);
    if (!f) return "Auto: the grid picks one notation for the column";
    if (f.kind === "custom") {
      const parsed = parseNumberPattern(f.pattern ?? "");
      if (typeof parsed === "string") return parsed;
    }
    return formatCellNumber(sample, f, formatNumber);
  };
  const p = await askParams(
    cols.length > 1 ? `Number format — ${cols.length} columns` : "Number format",
    [
      { key: "kind", label: "Display", type: "select", options, default: NUMBER_FORMAT_LABELS[current?.kind ?? "auto"] },
      { key: "digits", label: "Digits", type: "number", default: current?.digits ?? 3, hint: "decimal places, or significant digits" },
      { key: "thousands", label: "Thousands separators", type: "boolean", default: current?.thousands === true, hint: "Decimal places and Percent only" },
      {
        key: "pattern", label: "Custom pattern", type: "text", default: current?.pattern ?? "#,##0.00", placeholder: "#,##0.00",
        hint: "Custom pattern only: 0 and # for digits, one dot, E+0, %, and text around them (for example $#,##0.00 or 0.0E+00)",
        preview: show,
      },
    ],
    { confirmLabel: "Apply", message: "Display only — the stored numbers, copies, exports and plots keep full precision." },
  );
  if (!p) return;
  const format = read(p);
  if (format?.kind === "custom") {
    const parsed = parseNumberPattern(format.pattern ?? "");
    if (typeof parsed === "string") return void useApp.setState({ status: `number format not applied: ${parsed}` });
  }
  setColumnFormat(ds.id, cols, format);
}

/** Column width... : one pixel width for every column in `cols` (-1 is X), saved with the sheet; "back to default" resets. */
export async function columnWidthDialog(ds: Dataset, cols: readonly number[]): Promise<void> {
  noteDialog("Column width", ds, cols, columnWidthDialog);
  const now = ds.sheetView?.colWidths?.[cols[0]] ?? DEFAULT_COL_WIDTH;
  const p = await askParams(
    cols.length > 1 ? `Column width — ${cols.length} columns` : "Column width",
    [
      { key: "width", label: "Width (pixels)", type: "number", default: now, hint: `${MIN_COL_WIDTH} to ${MAX_COL_WIDTH}` },
      { key: "reset", label: "Back to the default width", type: "boolean", default: false },
    ],
    { confirmLabel: "Apply", message: "Saved with the sheet. Dragging a header edge, or double-clicking it to fit the content, does the same for one column." },
  );
  if (!p) return;
  const w = p.reset === true ? null : Number(p.width);
  if (w !== null && !Number.isFinite(w)) return void useApp.setState({ status: "column width not applied: type a number of pixels" });
  setColumnWidths(ds.id, Object.fromEntries(cols.map((c) => [c, w])));
}

/** Fill Column With (G12): a linear sequence or random numbers, asked for;
 *  row numbers need nothing and fill at once. */
export async function fillColumnsDialog(ds: Dataset, cols: readonly number[], kind: FillSpec["kind"]): Promise<void> {
  if (kind === "rownum") return fillColumns(ds.id, cols, { kind });
  noteDialog("Fill column with", ds, cols, (d, c) => fillColumnsDialog(d, c, kind));
  const seed = { key: "seed", label: "Seed", type: "number", default: 1, hint: "the same seed gives the same numbers (numpy RandomState)" } as const;
  const fields =
    kind === "linear"
      ? [{ key: "a", label: "Start", type: "number", default: 1 }, { key: "b", label: "Step", type: "number", default: 1 }] as const
      : kind === "uniform"
        ? [{ key: "a", label: "From (low)", type: "number", default: 0 }, { key: "b", label: "To (high)", type: "number", default: 1 }, seed] as const
        : [{ key: "a", label: "Mean", type: "number", default: 0 }, { key: "b", label: "SD", type: "number", default: 1 }, seed] as const;
  const title = { linear: "Fill with a linear sequence", uniform: "Fill with uniform random numbers", normal: "Fill with normal random numbers" }[kind];
  const p = await askParams(title, [...fields], { confirmLabel: "Fill", message: "Every row of the selected column(s); one undo step." });
  if (!p) return;
  const [a, b, s] = [Number(p.a), Number(p.b), Number(p.seed)];
  const spec: FillSpec = kind === "linear" ? { kind, start: a, step: b } : kind === "uniform" ? { kind, seed: s, low: a, high: b } : { kind, seed: s, mean: a, sd: b };
  fillColumns(ds.id, cols, spec);
}

/** Set Row Count (G12). A book still loading is loaded FIRST, so the count
 *  shown (and checked again on apply) is the full one, not the preview's. */
export async function setRowCountDialog(start: Dataset): Promise<void> {
  noteDialog("Set row count", start, [], setRowCountDialog);
  const resolved = await withResolved(useApp.getState, start.id, "setting the row count", (d) => d);
  if (!resolved.ok) return;
  const ds = resolved.value;
  const now = sidecarRowCount(ds.data.metadata, ds.data.time.length);
  const p = await askParams(
    "Set row count",
    [{ key: "rows", label: "Rows", type: "number", default: now, hint: `now ${now}` }],
    { confirmLabel: "Set", message: "More rows are added blank at the end; fewer cuts the rows past the count, in every column. Undo restores them." },
  );
  if (p) setRowCount(ds.id, Number(p.rows), now);
}

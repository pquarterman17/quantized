// The props of one worksheet grid row (GridRow.tsx) and of the cell cursor it draws.

import type { CSSProperties } from "react";

import type { ColumnAria } from "../../../lib/worksheetColumnView";
import type { CellTint } from "../../../lib/worksheetRules";
import type { CellFormatter } from "./cellFormat";
import type { CellFx } from "./cellFormulaView";
import type { TextColumnLayout } from "./textColumns";
import type { CellEditApi } from "./useCellEdit";
import type { MergeDraw } from "./useCellMerges";

export interface GridRowProps {
  r: number; // original row index
  time: number[];
  values: number[][];
  visibleCols: number[];
  leadingSpacer: number;
  trailingSpacer: number;
  colWidth: number;
  /** Per-column width (MAIN_PLAN #3) — resized columns differ from the
   *  uniform `colWidth`, which text columns keep. -1 = the pinned x column. */
  widthOf: (col: number) => number;
  gutterWidth: number;
  rowHeight: number;
  baseCount: number;
  isMasked: boolean;
  isFilteredOut: boolean;
  isSelected: boolean;
  selectedCols: Set<number>;
  onRowNumClick: (r: number, e: React.MouseEvent) => void;
  onRowContext?: (row: number, e: React.MouseEvent) => void;
  cellEdit: CellEditApi;
  /** Read-only Origin text columns (item 8), positioned by file order — see
   *  module doc above and textColumns.ts. */
  textLayout: TextColumnLayout;
  /** P1.6b: a column's level table, or `null` when it isn't categorical.
   *  Optional so every existing caller/test (plain numeric grids) is
   *  unaffected — omitting it renders every column the old numeric way. */
  catLevels?: (col: number) => string[] | null;
  /** P1.6b: commit a categorical cell's TYPED label (the "+ Add new
   *  level…" text box only) — see module doc. NOT used for picking an
   *  EXISTING option; that commits by CODE via `onEditCell` below
   *  (adversarial review P1: two levels differing only by case, e.g.
   *  "pass"/"PASS", are only unambiguous by INDEX — re-deriving the code
   *  from the picked label text through a case-insensitive match would
   *  silently resolve to the WRONG one). */
  onEditCategoricalCell?: (row: number, col: number, label: string) => void;
  /** The plain numeric cell committer (GridViewport's own `onEditCell`,
   *  forwarded through) — the categorical picker's "pick an existing
   *  option" path uses THIS, passing the option's own index directly,
   *  rather than going through `onEditCategoricalCell`'s label-based
   *  (case-insensitive) resolution. Required whenever `catLevels` is
   *  supplied; every existing caller/test that omits `catLevels` never
   *  reads it. */
  onEditCell?: (row: number, col: number, value: number, text?: string) => void;
  /** Every cell is read-only: the dataset is re-derived by the recalc (lib/rederived.ts). */
  readOnly?: boolean | string;
  /** A column's header name (-1 = x), which names the cell editor with its
   *  row ("A, row 3"); the editors have no visible label of their own. */
  colName?: (col: number) => string;
  /** A column's number formatter (-1 = x): GridViewport's per-column
   *  precision (cellFormat.gridFormatters). Omitted: fmtCell. */
  fmtOf?: (col: number) => CellFormatter;
  /** The grid's cell cursor (./useGridCursor.ts), all optional together:
   *  this row's DISPLAY position, each cell's cursor/range mark and DOM id
   *  (the grid's aria-activedescendant), and the pointer handlers. */
  cursor?: GridRowCursor;
  /** The blank entry row under the data: empty cells you can type into. */
  entry?: boolean;
  /** Pinned (frozen) value columns, left to right, and each one's sticky
   *  `left` (lib/worksheetColumnView.ts): drawn before the windowed run. */
  frozenCols?: number[];
  frozenLeft?: (col: number) => number;
  /** True column numbers (`aria-colindex`), set while some column is hidden so
   *  a screen reader still says which column a cell is. */
  colPos?: ColumnAria;
  /** Conditional-format tint per cell; a selected or cursor cell keeps its selection colour. */
  tintOf?: CellTint;
  /** Cell look (lib/cellLooks.ts): under the conditional tint; a selected cell keeps its selection colour. */
  lookOf?: (col: number, row: number) => CSSProperties | undefined;
  /** The cell-notes sidecar `{ [col]: { [row]: text } }` (lib/cellNotes.ts): a noted cell shows a corner mark and the note on hover. */
  notes?: Record<string, Record<string, string>>;
  /** The cell formulas (./cellFormulaView.ts): a formula cell shows a corner mark and its error or, with Show formulas, its text. */
  fx?: CellFx;
  /** The masked-cells sidecar `{ [col]: [number | "" per row] }` (lib/cellMask.ts): a masked cell (blank in the data) shows its number struck through. */
  masked?: Record<string, (number | string)[]>;
  /** A column's missing-value codes (lib/missingCodes.ts): a masked cell holding one shows it greyed (a code cell), not struck. */
  codeOf?: (col: number) => readonly (number | string)[] | undefined;
  /** A complex column's cell as text, "a + bi" (`full`: at full precision, for the editor), or undefined for any other column (lib/complexColumn.ts). */
  complexOf?: (col: number, row: number, full?: boolean) => string | undefined;
  /** Hidden rows between the row above and this one (W27): drawn as a gap mark on the row number. */
  hiddenBefore?: number;
  /** The row is inside the focused plot's row window: a bar beside its number (ROW_RANGE_CONTRACT 3.4). */
  inWindow?: boolean;
  /** The merged block a cell of this row belongs to (lib/cellMerges.ts): covered cells show no value, one cell draws the block. */
  mergeOf?: (col: number) => MergeDraw | undefined;
  /** The sheet's id and metadata, for the pictures of graphs it holds (lib/cellGraphs.ts). */
  sheet?: { id: string; metadata: Record<string, unknown> | undefined };
}

export interface GridRowCursor {
  pos: number;
  mark: (pos: number, col: number) => "cursor" | "range" | null;
  cellId: (pos: number, col: number) => string;
  onCellDown: (pos: number, col: number, e: React.MouseEvent) => void;
  onCellEnter: (pos: number, col: number, e: React.MouseEvent) => void;
  /** Right-click on a data cell: the cell menu (Cut / Copy / Paste / Clear). */
  onCellContext?: (pos: number, col: number, e: React.MouseEvent) => void;
  /** Double-click on a locked cell (computed, mirror, read-only sheet): says why it cannot be edited. */
  onLockedEdit?: (pos: number, col: number) => void;
}

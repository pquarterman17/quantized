// Rectangular block operations for the worksheet (MAIN_PLAN #34): copy, paste,
// clear and fill-down over a row × column selection.
//
// A separate hook rather than more of useWorksheetView.ts, which is already
// 600+ lines — the size-ratchet habit applies to a hook file even where no test
// enforces it. All the translation logic is pure in lib/clipboardGrid.ts; this
// file only reads the current selection, calls the store, and reports.
//
// Every operation goes through `setCellBlock`, NOT a loop of `setCellValue`:
// one undo entry, one recompute, one macro line. A paste that took N presses of
// Ctrl+Z to reverse would not be a usable undo model.

import { clipboardHere } from "../../../lib/focusedDoc";
import { copyText } from "../../../lib/clipboard";
import { columnTypeOf, copiedText } from "../../../lib/cellText";
import { columnTimeKind } from "../../../lib/columnKind";
import { isoText } from "../../../lib/columnTime";
import { parseTimeCell } from "../../../lib/columnTimeParse";
import { setNoteClip } from "../../../lib/cellNotesClip";
import { copyTableAsync, tableToHtml, tableToPlain } from "../../../lib/clipboardTable";
import { trimGrid } from "../../../lib/clipboardTrim";
import { displayedBlock, headerOf } from "./copyAs";
import {
  clearEdits,
  clipboardCellText,
  fillDownEdits,
  fillRightEdits,
  gridToClipboardText,
  parseClipboardGrid,
  pasteEdits,
  pasteTargetRows,
  type PasteBounds,
} from "../../../lib/clipboardGrid";
import type { SeriesDirection, SeriesUnit } from "../../../lib/gridSeries";
import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import { formsNote, skippedNotice, STICKY_MS } from "../../../lib/pasteNotice";
import { toast } from "../../../store/toasts";
import { mirrorBlockWhy, refuseMirrorEdit } from "../../../store/mirrorEditRefusal";
import { looksAfter, notesAfter, notesAfterPaste } from "../../../store/cellNotesPaste";
import { useApp } from "../../../store/useApp";
import { askThenEdit } from "./keptFormulaView";
import { runSeriesFill } from "./seriesFillRun";
import { maskOps, type MaskOps } from "./cellMaskOps";
import { onLoadFailure, runLazy } from "../../../lib/runLazy";

export interface BlockOpsSource {
  datasetId: string;
  /** Selected original-row indices (unsorted is fine — helpers sort). */
  rows: number[];
  /** Selected column indices; -1 is the x/time column. */
  cols: number[];
  /** The VISIBLE rows in display order (after filter + sort). Cell ops walk
   *  this, so they land where the user sees them and skip hidden rows. */
  order: readonly number[];
  /** Row count of the dataset. */
  rowCount: number;
  /** Writable value columns — total columns minus computed/formula ones. */
  writableCols: number;
  /** Current cell value; null when missing. */
  valueAt: (row: number, col: number) => number | null | undefined;
  /** A categorical column's level table; pasted labels map through it. */
  levelsAt?: (col: number) => readonly string[] | null | undefined;
  setStatus: (msg: string) => void;
}

export interface BlockOpsApi {
  copyBlock: () => void;
  /** Copy then clear — the spreadsheet Cut. */
  cutBlock: () => void;
  pasteBlock: () => void;
  /** Copy with each column's display format applied (what the grid shows). */
  copyDisplayed?: () => void;
  /** Copy as an HTML table (plain-text fallback) for Word / PowerPoint. */
  copyTable?: () => void;
  /** Copy as tab-separated TEXT whose first line is the column headers (a text editor or terminal has no table flavour to carry them). */
  copyWithHeaders?: () => void;
  /** Paste with leading and trailing spaces stripped from every cell. */
  pasteTrimmed?: () => void;
  clearBlock: () => void;
  fillDown: () => void;
  fillRight?: () => void;
  /** Fill a number series (or, with `unit`, a date series) down or across the selection. */
  fillSeries?: (direction: SeriesDirection, unit?: SeriesUnit) => void;
  /** A selected column holds dates, so the date series entries apply. */
  hasDates?: boolean;
  /** Insert blank rows above the selection (MAIN_PLAN #34). */
  insertRows: () => void;
  /** Delete the selected rows (MAIN_PLAN #34). */
  deleteRows: () => void;
  /** Mask Cells over the selected block (W25; ./cellMaskOps.ts). */
  mask?: () => MaskOps;
  /** Matrix from the selected block (its SOURCE rows, ascending) and from three XYZ columns (plan item 58). */
  mapRange?: () => void;
  xyzToMatrix?: () => void;
  /** True when a rectangular selection exists to act on. */
  hasBlock: boolean;
  /** True when rows are selected — the row operations need rows, not a block. */
  hasRows: boolean;
}

/** Cell count past which a paste announces itself first. Chosen as the point
 *  where the apply plus React's re-render stops being imperceptible on a
 *  mid-range machine; below it, a status message would flash and vanish. */
export const LARGE_PASTE_CELLS = 5_000;

/** Ascending, de-duplicated — the order a spreadsheet block is read in. */
function ordered(xs: readonly number[]): number[] {
  return [...new Set(xs)].sort((a, b) => a - b);
}

// The matrix questions load on first use (store/matrixDialogs.ts).
const asking = () => runLazy("Loading matrix tools…", () => import("../../../store/matrixDialogs"));

export function useWorksheetBlockOps(src: BlockOpsSource): BlockOpsApi {
  const setCellBlock = useApp((s) => s.setCellBlock);
  const insertRowsAction = useApp((s) => s.insertRows);
  const deleteRowsAction = useApp((s) => s.deleteRows);
  // The store refuses value edits on a re-derived dataset; refuse here first
  // too, so the "pasted/cleared N" report never overwrites that notice.
  const refusal = useApp((s) => {
    const d = s.datasets.find((x) => x.id === src.datasetId);
    return d != null && isRederived(d) ? editRefusalNotice(d) : null;
  });
  // The dataset the copy options format from (a selector: a stable reference).
  const ds = useApp((s) => s.datasets.find((x) => x.id === src.datasetId));
  const ask = (editCols: readonly number[], go: () => void): void => askThenEdit(ds, editCols, go); // columns that keep a formula: ask once
  function refused(): boolean {
    if (refusal) src.setStatus(refusal);
    return refusal != null;
  }
  /** True (and refused with the reason) when the block aims only at a mirror column. */
  function mirrorRefused(targetCols: readonly number[]): boolean {
    const why = ds ? mirrorBlockWhy(ds, targetCols, src.writableCols) : null;
    if (why) refuseMirrorEdit(why);
    return why !== null;
  }
  // Row insert/delete edit the DATA, so they read the selection in index order.
  const rows = ordered(src.rows);
  const cols = ordered(src.cols);
  const bounds: PasteBounds = {
    rows: src.rowCount,
    writableCols: src.writableCols,
    levelsAt: src.levelsAt,
    timeParse: (c, text) => {
      const ct = ds ? columnTimeKind(ds, c) : null;
      return ct ? parseTimeCell(text, ct) : null; // dates, times, months and weekdays are read as such
    },
    typeAt: (c) => {
      const t = ds && c >= 0 ? columnTypeOf(ds, c) : "number";
      return t === "number" ? undefined : t; // a Text, Text and numbers or complex column takes text
    },
  };
  const hasBlock = rows.length > 0 && cols.length > 0;

  // Cell ops read the selection in DISPLAY order (filter + sort): a copy, paste
  // or fill lands where the user sees it, and a hidden row is never touched.
  // Computed on demand — it walks every visible row, which a render needn't pay.
  function viewRows(): number[] {
    const sel = new Set(src.rows);
    return src.order.filter((r) => sel.has(r));
  }

  /** The block as the grid displays it (categorical labels, blanks). */
  function displayGrid(block: number[]): string[][] {
    // A date goes out as ISO text (lossless, and any pattern reads it back); a time, month or weekday as its number.
    return block.map((r) => cols.map((c) => (ds && copiedText(ds, r, c)) || (ds && columnTimeKind(ds, c)?.kind === "date" ? isoText(src.valueAt(r, c)) : clipboardCellText(src.valueAt(r, c), c >= 0 ? src.levelsAt?.(c) : null))));
  }

  function copyBlock() {
    const block = viewRows();
    if (block.length === 0 || cols.length === 0) {
      src.setStatus("select rows and columns first");
      return;
    }
    // The plain text has no header row: it round-trips back into a paste (which
    // reads text only), and a header would land in the first data row. The
    // HTML flavour, which Word and Excel prefer, carries the column headers so
    // the paste there becomes a real table. Same full-precision cells in both.
    const grid = displayGrid(block);
    const text = gridToClipboardText(grid);
    const headers = ds ? cols.map((c) => headerOf(ds, c)) : null;
    void copyTableAsync(tableToHtml(headers, grid), text).then((r) => {
      const ok = r !== false;
      if (ok) setNoteClip(text, ds?.data.metadata, block, cols, true); // an in-app paste can carry the notes
      src.setStatus(ok ? `copied ${block.length}×${cols.length} block` : "clipboard unavailable");
    });
  }

  /** The selection as displayed, or null (with a status) when there is none. */
  function displayedSelection() {
    const block = viewRows();
    if (block.length === 0 || cols.length === 0 || !ds) {
      src.setStatus("select rows and columns first");
      return null;
    }
    return { block, ...displayedBlock(ds, block, cols) };
  }

  function copyDisplayed() {
    const sel = displayedSelection();
    if (!sel) return;
    void copyText(tableToPlain(null, sel.grid)).then((ok) =>
      src.setStatus(ok ? `copied ${sel.block.length}×${cols.length} block as displayed` : "clipboard unavailable"),
    );
  }

  function copyWithHeaders() {
    const block = viewRows();
    if (block.length === 0 || cols.length === 0 || !ds) {
      src.setStatus("select rows and columns first");
      return;
    }
    void copyText(tableToPlain(cols.map((c) => headerOf(ds, c)), displayGrid(block))).then((ok) =>
      src.setStatus(ok ? `copied ${block.length}×${cols.length} block with column headers` : "clipboard unavailable"),
    );
  }

  function copyTable() {
    const sel = displayedSelection();
    if (!sel) return;
    // Built synchronously, written at once: the write starts inside the click.
    void copyTableAsync(tableToHtml(sel.headers, sel.grid), tableToPlain(sel.headers, sel.grid)).then((r) =>
      src.setStatus(
        r === "html"
          ? `copied ${sel.block.length}×${cols.length} block as a table`
          : r === "text"
            ? "copied as plain text — this browser cannot put a table on the clipboard"
            : "clipboard unavailable",
      ),
    );
  }

  function pasteBlock(trim = false) {
    if (refused() || mirrorRefused(cols.slice(0, 1))) return;
    const anchor = viewRows()[0];
    if (anchor === undefined || cols.length === 0) {
      src.setStatus("select the top-left cell to paste into");
      return;
    }
    void clipboardHere()
      ?.readText()
      .then((text) => {
        const parsed = parseClipboardGrid(text);
        const grid = trim ? trimGrid(parsed) : parsed;
        if (grid.length === 0) {
          src.setStatus("clipboard is empty");
          return;
        }
        const targets = pasteTargetRows(src.order, anchor);
        const result = pasteEdits(grid, targets, cols[0], bounds);
        const { edits, clippedCells, readOnlyCells, skippedCells, newLevels, firstRefusal } = result;
        const sticky = skippedNotice(result, (c) => (c < 0 ? "x" : ds?.data.labels[c] ?? `column ${c + 1}`));
        if (sticky) toast(sticky, "danger", { ttlMs: STICKY_MS, replaces: "paste-skipped" });
        const skipped = skippedCells ? `skipped ${skippedCells} ${firstRefusal ? `it could not read (${firstRefusal})` : "non-numeric"}` : "";
        if (edits.length === 0) {
          src.setStatus(skipped ? `nothing pasted, ${skipped}` : "nothing pasted (outside the sheet or read-only columns)");
          return;
        }
        // MAIN #34: say something BEFORE a big apply, not after. The apply is
        // O(rows + edits) and a normal paste lands inside a frame, so this is
        // not a progress bar — it is the honest fix for the only case that can
        // actually stall: a very large block, where a silent freeze reads as a
        // hang. Below the threshold nothing is announced, because a message
        // that flashes for 3 ms is noise.
        if (edits.length >= LARGE_PASTE_CELLS) {
          src.setStatus(`pasting ${edits.length.toLocaleString()} cells…`);
        }
        ask([...new Set(edits.map((e) => e.col))], () => {
        // D16: an in-app paste replaces the pasted cells' notes (after the paste, which owns the undo entry).
        notesAfterPaste(setCellBlock(src.datasetId, edits, "paste cells", newLevels), src.datasetId, text, edits, targets, cols[0], grid);
        // Say what was DROPPED. Silently ignoring overflow is how a user ends up
        // believing a paste landed when half of it did not.
        const notes = [
          clippedCells ? `${clippedCells} outside the sheet` : "",
          readOnlyCells ? `${readOnlyCells} on read-only columns` : "",
        ].filter(Boolean);
        const added = Object.values(newLevels).reduce((n, l) => n + l.length, 0);
        const extra = [skipped, ...formsNote(result), added ? `added ${added} level${added === 1 ? "" : "s"}` : ""].filter(Boolean);
        src.setStatus(
          `pasted ${edits.length} cell${edits.length === 1 ? "" : "s"}` +
            extra.map((e) => `, ${e}`).join("") +
            (notes.length ? ` — dropped ${notes.join(", ")}` : ""),
        );
        });
      })
      .catch(() => src.setStatus("clipboard read unavailable"));
  }

  function clearBlock() {
    if (refused() || mirrorRefused(cols)) return;
    const block = viewRows();
    if (block.length === 0 || cols.length === 0) {
      src.setStatus("select rows and columns first");
      return;
    }
    const edits = clearEdits(block, cols, bounds);
    if (edits.length === 0) {
      src.setStatus("nothing to clear (read-only columns)");
      return;
    }
    ask(cols, () => {
      setCellBlock(src.datasetId, edits, "clear cells");
      src.setStatus(`cleared ${edits.length} cell${edits.length === 1 ? "" : "s"}`);
    });
  }

  function fillDown() {
    if (refused() || mirrorRefused(cols)) return;
    const edits = fillDownEdits(viewRows(), cols, bounds, src.valueAt, (r, c) => (ds ? copiedText(ds, r, c) : undefined));
    if (edits.length === 0) {
      src.setStatus("select at least two rows to fill down");
      return;
    }
    const from = [...new Set(viewRows())].filter((r) => r >= 0 && r < bounds.rows)[0];
    ask(cols, () => {
      setCellBlock(src.datasetId, edits, "fill down");
      carryFormulas(edits.map((e) => ({ from: { row: from, col: e.col }, to: { row: e.row, col: e.col } })));
      src.setStatus(`filled ${edits.length} cell${edits.length === 1 ? "" : "s"}`);
    });
  }

  /** Cell formulas of a fill follow the cells they fill (store/cellFormulaRun.ts); the module loads only for a sheet that has some. */
  function carryFormulas(pairs: { from: { row: number; col: number }; to: { row: number; col: number } }[]): void {
    if (ds?.colFormulas) void runLazy("Loading formulas…", () => import("../../../store/cellFormulaRun")).then((m) => m.fillFormulas(src.datasetId, pairs), onLoadFailure);
  }

  function fillRight() {
    if (refused() || mirrorRefused(cols)) return;
    const [first, ...rest] = [...cols].filter((c) => c >= 0);
    const { edits, skipped } = fillRightEdits(viewRows(), cols, bounds, src.valueAt);
    const note = skipped ? `, skipped ${skipped} (a category cell only fills a column that has that category)` : "";
    if (edits.length === 0) return src.setStatus(skipped ? `nothing filled${note}` : "select at least two columns to fill right");
    ask(rest, () => {
      setCellBlock(src.datasetId, edits, "fill right");
      carryFormulas(edits.map((e) => ({ from: { row: e.row, col: first }, to: { row: e.row, col: e.col } })));
      src.setStatus(`filled ${edits.length} cell${edits.length === 1 ? "" : "s"}${note}`);
    });
  }

  function fillSeries(direction: SeriesDirection, unit?: SeriesUnit) {
    if (refused() || mirrorRefused(cols)) return;
    // Across walks the columns of each row in DISPLAY order; down walks the rows.
    ask(cols, () => runSeriesFill(ds, src, viewRows(), cols, bounds, setCellBlock, direction, unit));
  }

  function cutBlock() {
    if (refused() || mirrorRefused(cols)) return;
    const block = viewRows();
    if (block.length === 0 || cols.length === 0) {
      src.setStatus("select rows and columns first");
      return;
    }
    // Copy FIRST and only clear once the clipboard write resolved — a cut that
    // clears after a failed copy destroys data with nowhere to paste it.
    const text = gridToClipboardText(displayGrid(block));
    void copyText(text).then((ok) => {
      if (!ok) {
        src.setStatus("clipboard unavailable — nothing was cut");
        return;
      }
      setNoteClip(text, ds?.data.metadata, block, cols);
      const edits = clearEdits(block, cols, bounds);
      if (edits.length === 0) {
        src.setStatus("copied, but those columns are read-only");
        return;
      }
      // A cut MOVES the notes: the cleared cells give them up here, and the paste record (taken at copy time) attaches them.
      // Say so when it did: a cut with no paste after it has taken the notes off the sheet (Undo puts them back).
      ask(cols, () => {
        const cut = setCellBlock(src.datasetId, edits, "cut cells");
        looksAfter(cut, (m) => m.clearLooks(src.datasetId, edits)); // the cut cells give up their own looks too (the copy record carries them)
        notesAfter(cut, (m) => {
          const moved = m.clearNotes(src.datasetId, edits);
          if (moved > 0) src.setStatus(`cut ${edits.length} cell${edits.length === 1 ? "" : "s"} and ${moved} note${moved === 1 ? "" : "s"} — paste to move them, Undo to put them back`);
        });
        src.setStatus(`cut ${edits.length} cell${edits.length === 1 ? "" : "s"}`);
      });
    });
  }

  function insertRows() {
    if (refused()) return;
    if (rows.length === 0) {
      src.setStatus("select a row to insert above");
      return;
    }
    // Insert as many rows as are selected, above the topmost — the spreadsheet
    // convention, and it makes "make room for 3 more" one gesture.
    insertRowsAction(src.datasetId, rows[0], rows.length);
    src.setStatus(`inserted ${rows.length} row${rows.length === 1 ? "" : "s"}`);
  }

  function deleteRows() {
    if (refused()) return;
    if (rows.length === 0) {
      src.setStatus("select rows to delete");
      return;
    }
    deleteRowsAction(src.datasetId, rows);
    src.setStatus(`deleted ${rows.length} row${rows.length === 1 ? "" : "s"}`);
  }

  return {
    copyBlock,
    cutBlock,
    pasteBlock: () => pasteBlock(),
    copyDisplayed,
    copyTable,
    copyWithHeaders,
    pasteTrimmed: () => pasteBlock(true),
    clearBlock,
    fillDown,
    fillRight,
    fillSeries,
    hasDates: ds != null && cols.some((c) => columnTimeKind(ds, c)?.kind === "date"),
    insertRows,
    deleteRows,
    // A function, not a getter: `viewRows` walks every row, and the cell cursor
    // spreads this object on each render (a spread reads getters).
    mask: () => maskOps(ds, viewRows(), cols),
    mapRange: () => void asking().then((m) => m.mapFromRangeAsking(src.datasetId, rows, cols), onLoadFailure),
    xyzToMatrix: () => void asking().then((m) => m.xyzToMatrixAsking(src.datasetId), onLoadFailure),
    hasBlock,
    hasRows: rows.length > 0,
  };
}

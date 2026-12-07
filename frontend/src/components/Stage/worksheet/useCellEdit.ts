// Cell-edit state for the worksheet grid: at most one cell editing at a time
// across the WHOLE grid (simpler than per-row state now that rows are
// separately-rendered windowed items). Enter/blur commits via `onCommit`;
// Escape cancels without committing. Extracted from the old WorksheetTable's
// local `edit`/`draft` state (WORKSHEET_PLAN item 2) so GridRow stays a thin
// renderer.
//
// Two ways in, as in Origin and every spreadsheet: TYPING over a cell starts
// an "enter" edit (the keystroke replaces the value, and an arrow key commits
// and moves on), while F2 or a double-click starts an "edit" edit (the value is
// kept, and the arrows move the caret). The grid's cell cursor
// (./useGridCursor.ts) installs `onKey` to make Enter/Tab/arrows move it.
//
// A non-number typed into a numeric cell is REFUSED, not written: it used to
// become a silent blank (Number("abc") is NaN, the "missing" marker).

import { useRef, useState } from "react";

import { parseCell } from "../../../lib/clipboardGrid";
import { type ColumnTime, formatTimeCell } from "../../../lib/columnTime";
import { parseTimeCell } from "../../../lib/columnTimeParse";
import { fmtClockCell, fmtDateCell } from "./cellFormat";
import type { ColumnType } from "../../../lib/cellText";
import { formatComplex, readComplex } from "../../../lib/complexColumn";
import { readMixedCell } from "../../../lib/columnTypeConvert";

export interface CellEditTarget {
  row: number;
  /** -1 = the x/time column. */
  col: number;
}

export type CellEditMode = "enter" | "edit";

export interface CellEditApi {
  target: CellEditTarget | null;
  draft: string;
  setDraft: (v: string) => void;
  /** How the edit started — see the module doc. */
  mode: CellEditMode;
  isEditing: (row: number, col: number) => boolean;
  /** `typed` replaces the value (type-to-edit, "enter" mode); without it the
   *  current value is kept for editing ("edit" mode). */
  startEdit: (row: number, col: number, current: number | undefined, typed?: string, text?: string) => void;
  /** Commit the draft; false (editor left open) when it is not a number. */
  commit: () => boolean;
  cancel: () => void;
  /** The editor's keydown, when a cell cursor drives it (Enter/Tab/arrows
   *  move the cursor); absent → Enter commits and Escape cancels. */
  onKey?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

/** A cell of a date, time, month or weekday column as the editor first shows it: the pattern, except that a date
 *  keeps its full time of day (`YYYY-MM-DD HH:MM:SS`) so editing a day never silently drops the hours. */
export function editText(v: number | undefined, ct: ColumnTime): string {
  if (ct.kind === "date") return fmtDateCell(v);
  if (ct.kind === "time") return v != null && v >= 0 && v < 86400 ? fmtClockCell(v) : String(v); // a value past midnight keeps its number: the clock would wrap it
  return formatTimeCell(v, ct);
}

/** `kindOf`: which columns hold dates, times, months or weekdays (lib/columnKind.ts); their cells are edited as such,
 *  and a text that cannot be read is refused with the reason (`onReject(text, reason)`). */
export function useCellEdit(
  onCommit: (row: number, col: number, value: number, text?: string) => void,
  onReject?: (text: string, reason?: string) => void,
  kindOf?: (col: number) => ColumnTime | null,
  /** A Text or Text and numbers column takes text (lib/cellText.ts): its draft is read as text, or as a number or text. */
  typeOf?: (col: number) => ColumnType,
): CellEditApi {
  const [target, setTarget] = useState<CellEditTarget | null>(null);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<CellEditMode>("edit");
  // The edit as of RIGHT NOW, not as of the last render: a key that commits
  // and then moves focus back to the grid blurs the editor synchronously,
  // and that blur must see the edit already closed — or it commits twice.
  const live = useRef<CellEditTarget | null>(null);
  const close = () => {
    live.current = null;
    setTarget(null);
  };

  return {
    target,
    draft,
    setDraft,
    mode,
    isEditing: (row, col) => live.current != null && live.current.row === row && live.current.col === col,
    startEdit: (row, col, current, typed, text) => {
      live.current = { row, col };
      setTarget({ row, col });
      setMode(typed === undefined ? "edit" : "enter");
      const ct = kindOf?.(col);
      const shown = ct ? editText(current, ct) : String(current);
      setDraft(typed ?? text ?? (current != null && Number.isFinite(current) ? shown : ""));
    },
    commit: () => {
      const at = live.current;
      if (!at) return true;
      // Blank -> NaN (a deliberate "missing" marker); otherwise the number,
      // read the way a paste reads it ("1,500" yes, "1,5" or "abc" no).
      const type = typeOf?.(at.col) ?? "number";
      if (type === "complex") {
        const z = readComplex(draft);
        if (z && "error" in z) return onReject?.(draft, z.error), false;
        close();
        onCommit(at.row, at.col, Number.NaN, z ? formatComplex(z.re, z.im) : "");
        return true;
      }
      if (type !== "number") {
        const m = type === "mixed" ? readMixedCell(draft) : null; // a Text column keeps every draft as typed
        close();
        if (m && "number" in m) onCommit(at.row, at.col, m.number);
        else if (m === null && type === "mixed") onCommit(at.row, at.col, Number.NaN);
        else onCommit(at.row, at.col, Number.NaN, m ? m.text : draft);
        return true;
      }
      const ct = kindOf?.(at.col);
      // `=` starts a cell formula (lib/cellFormulaRefs.ts): it goes to the owner as text, with a missing value, and is read there.
      if (!ct && at.col >= 0 && draft.trimStart().startsWith("=")) {
        close();
        onCommit(at.row, at.col, Number.NaN, draft.trim());
        return true;
      }
      const read = ct ? parseTimeCell(draft, ct) : null;
      const v = read ? ("value" in read ? read.value : null) : parseCell(draft);
      if (v === null) {
        onReject?.(draft, read && "error" in read ? read.error : undefined);
        return false;
      }
      close();
      onCommit(at.row, at.col, v);
      return true;
    },
    cancel: close,
  };
}

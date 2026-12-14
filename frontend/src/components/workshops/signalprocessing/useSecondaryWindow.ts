// The SECOND worksheet's window of a cross-worksheet correlation (owner decisions 2026-12-13): its own rows (1-based
// worksheet rows, shown as typed) OR an X span in THAT sheet's own X units, plus rows picked on that sheet, never the first
// sheet's window. Absent = the whole sheet. The hook owns the boxes, the recipe's window and the rows the run reads from that
// sheet, so the preview, the Create and the status line all say the same thing. Mount it once, in the panel.
//
// An X span is typed only: the plot's X belongs to the sheet the plot shows (and to the first sheet's section), so no plot
// control fills the second sheet's boxes (analysisselection/plotXGuard's lesson). Picked rows are taken from the worksheet
// selection of THAT sheet (`useApp.selection`), with the sheet's row count at the time; a sheet whose row count has changed
// since is refused (a live pick is positions, and a row edit would have moved them), never read on other rows. A saved
// recipe's picked rows do follow row edits (store/recipeRowShift).

import { useEffect, useMemo, useState } from "react";

import type { SignalRange } from "../../../lib/signalRange";
import { secondaryRecipeInputData } from "../../../lib/spectralSecondaryWindow";
import type { DataStruct, Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";

export type SecondaryWindowKind = "rows" | "x";

export interface SecondaryWindow {
  /** Which kind of span the boxes hold: worksheet rows or X values (one or the other, as the first sheet's section). */
  kind: SecondaryWindowKind;
  setKind: (kind: SecondaryWindowKind) => void;
  from: string;
  to: string;
  setFrom: (text: string) => void;
  setTo: (text: string) => void;
  /** The X span's ends, in the second sheet's own X units. */
  xFrom: string;
  xTo: string;
  setXFrom: (text: string) => void;
  setXTo: (text: string) => void;
  /** The rows picked on the second sheet (0-based, ascending), or null. */
  picked: number[] | null;
  /** How many rows are selected on the second sheet's worksheet right now (0 = none, or another sheet is selected). */
  selectable: number;
  pickSelected: () => void;
  clearPicked: () => void;
  /** Back to the whole sheet. */
  clear: () => void;
  /** The recipe's window for the second sheet (undefined = whole sheet). */
  window: SignalRange | undefined;
  /** What the run reads from the second sheet (undefined while there is none or it is refused). */
  input: DataStruct | undefined;
  /** Why the second sheet cannot be read ("" = it can): an incomplete or backwards window, or rows not on that sheet. */
  problem: string;
}

/** `useRows` is the panel's "read every row" choice for the first sheet (the second follows it unless it has a window). */
export function useSecondaryWindow(secondary: Dataset | null, useRows: boolean): SecondaryWindow {
  const [kind, setKindRaw] = useState<SecondaryWindowKind>("rows");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [xFrom, setXFrom] = useState("");
  const [xTo, setXTo] = useState("");
  const [pick, setPick] = useState<{ ids: number[]; sheetRows: number } | null>(null);
  const selection = useApp((s) => s.selection);
  const reset = () => { setFrom(""); setTo(""); setXFrom(""); setXTo(""); setPick(null); };
  useEffect(() => { reset(); }, [secondary?.id]); // rows and X values of one sheet mean nothing on another
  const setKind = (next: SecondaryWindowKind) => {
    setKindRaw(next);
    if (next === "rows") { setXFrom(""); setXTo(""); } else { setFrom(""); setTo(""); } // a window is rows OR X, never both
  };
  const selectable = secondary && selection?.datasetId === secondary.id
    ? new Set(selection.rows.filter((row) => row >= 0 && row < secondary.data.time.length)).size
    : 0;
  const pickSelected = () => {
    if (!secondary || !selection || selection.datasetId !== secondary.id) return;
    const ids = [...new Set(selection.rows)].filter((row) => row >= 0 && row < secondary.data.time.length).sort((a, b) => a - b);
    if (ids.length) setPick({ ids, sheetRows: secondary.data.time.length });
  };
  const parsed = useMemo((): { window?: SignalRange; problem: string } => {
    const picked = pick?.ids;
    let span: SignalRange = {};
    if (kind === "rows" && (from.trim() !== "" || to.trim() !== "")) {
      const a = Number(from);
      const b = Number(to);
      if (from.trim() === "" || to.trim() === "") return { problem: "Enter both the first and the last row of the second worksheet's window, or clear it." };
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < 1) return { problem: "The second worksheet's rows must be whole row numbers from 1." };
      if (a > b) return { problem: `The second worksheet's first row (${a}) must not be after its last row (${b}).` };
      span = { rows: [a - 1, b - 1] };
    }
    if (kind === "x" && (xFrom.trim() !== "" || xTo.trim() !== "")) {
      const a = Number(xFrom);
      const b = Number(xTo);
      if (xFrom.trim() === "" || xTo.trim() === "") return { problem: "Enter both ends of the second worksheet's X window, or clear it." };
      if (!Number.isFinite(a) || !Number.isFinite(b)) return { problem: "The second worksheet's X window ends must be numbers." };
      if (!(a < b)) return { problem: `The second worksheet's X window must have its first end (${xFrom.trim()}) below its last (${xTo.trim()}).` };
      span = { x: [a, b] };
    }
    const window: SignalRange = { ...span, ...(picked ? { rowIds: picked } : {}) };
    return { window: window.x || window.rows || window.rowIds ? window : undefined, problem: "" };
  }, [kind, from, to, xFrom, xTo, pick]);
  const read = useMemo((): { input?: DataStruct; problem: string } => {
    if (!secondary || parsed.problem) return { problem: "" };
    if (pick && pick.sheetRows !== secondary.data.time.length) {
      return { problem: `Second worksheet "${secondary.name}": its rows changed after the ${pick.ids.length} rows were picked (${pick.sheetRows.toLocaleString()} rows then, ${secondary.data.time.length.toLocaleString()} now). Pick them again.` };
    }
    try {
      return { input: secondaryRecipeInputData({ ...(useRows ? {} : { inputRows: "analysis-view" as const }), secondarySource: { fitRange: parsed.window } }, secondary), problem: "" };
    } catch (e) {
      return { problem: e instanceof Error ? e.message : "The second worksheet's rows cannot be read." };
    }
  }, [secondary, parsed, useRows, pick]);
  return {
    kind, setKind, from, to, setFrom, setTo, xFrom, xTo, setXFrom, setXTo,
    picked: pick?.ids ?? null, selectable, pickSelected, clearPicked: () => setPick(null), clear: reset,
    window: parsed.window, input: read.input, problem: parsed.problem || read.problem,
  };
}

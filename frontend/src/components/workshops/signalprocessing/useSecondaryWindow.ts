// The SECOND worksheet's row window of a cross-worksheet correlation (owner decision 2026-12-13): its own From / To
// (1-based worksheet rows, shown as typed), never the first sheet's window. Absent = the whole sheet. The hook owns the
// two boxes, the recipe's window and the rows the run reads from that sheet, so the preview, the Create and the
// status line all say the same thing. Mount it once, in the panel.

import { useEffect, useMemo, useState } from "react";

import type { SignalRange } from "../../../lib/signalRange";
import { secondaryRecipeInputData } from "../../../lib/spectralSecondaryWindow";
import type { DataStruct, Dataset } from "../../../lib/types";

export interface SecondaryWindow {
  from: string;
  to: string;
  setFrom: (text: string) => void;
  setTo: (text: string) => void;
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
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => { setFrom(""); setTo(""); }, [secondary?.id]); // rows of one sheet mean nothing on another
  const parsed = useMemo((): { window?: SignalRange; problem: string } => {
    if (from.trim() === "" && to.trim() === "") return { problem: "" };
    const a = Number(from);
    const b = Number(to);
    if (from.trim() === "" || to.trim() === "") return { problem: "Enter both the first and the last row of the second worksheet's window, or clear it." };
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < 1) return { problem: "The second worksheet's rows must be whole row numbers from 1." };
    if (a > b) return { problem: `The second worksheet's first row (${a}) must not be after its last row (${b}).` };
    return { window: { rows: [a - 1, b - 1] }, problem: "" };
  }, [from, to]);
  const read = useMemo((): { input?: DataStruct; problem: string } => {
    if (!secondary || parsed.problem) return { problem: "" };
    try {
      return { input: secondaryRecipeInputData({ ...(useRows ? {} : { inputRows: "analysis-view" as const }), secondarySource: { fitRange: parsed.window } }, secondary), problem: "" };
    } catch (e) {
      return { problem: e instanceof Error ? e.message : "The second worksheet's rows cannot be read." };
    }
  }, [secondary, parsed, useRows]);
  return {
    from, to, setFrom, setTo, clear: () => { setFrom(""); setTo(""); },
    window: parsed.window, input: read.input, problem: parsed.problem || read.problem,
  };
}

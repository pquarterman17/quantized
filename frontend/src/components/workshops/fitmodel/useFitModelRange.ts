// Fit Model's X range: ONE chosen continuous predictor (docs/analysis_range_contract.md). The model has several
// predictors and no single X, so the range section offers the model's continuous predictors in a picker and the
// window applies to the rows whose chosen predictor lies in it. With no continuous predictor the tool is rows only.
//
// The window lives on the tool's own selection item (`range`) with the column it is in (`rangeCol`, the picker's
// value, -1 = the worksheet X). Fail closed, so a window is never read on another column:
//   * picking another predictor clears the window (its numbers were another column's);
//   * a window whose column is not a continuous predictor of the model now (a term removed, a reopened result whose
//     column is unknown) REFUSES the fit with the reason (lib/analysisInputs via useSubsetXInputs); it is never
//     cleared on its own, which would widen a reopened result to every row, nor read on the first predictor;
//   * a reopened result's window lands without its column (the shared replay knows no columns): the column is stamped
//     from `pendingRangeColumn` once that exact window is in the slot, and not before.

import { useCallback, useEffect, useMemo } from "react";

import { modelColumns } from "../../../lib/fitModel";
import { isTextKey } from "../../../lib/fitModelText";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitModelStore } from "../../../store/fitModel";
import { useApp } from "../../../store/useApp";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";

const TOOL = "fit-model";

export interface FitModelRangeState {
  /** The continuous predictors of the model (the response excluded), in model order: what the range can be read on. */
  options: { index: number; label: string }[];
  /** The column the window is on (or, with none set, the one a typed window would be on); null: none to read it on. */
  col: number | null;
  /** The window's column when it is not one of `options` (a refused window): the picker still names it. */
  staleLabel: string | null;
  /** `inputs.xKey` for the fit: the window's column, undefined without a window or with no column to read it on. */
  xKey: number | undefined;
  pick: (col: number) => void;
  /** Move the window's column with the worksheet's columns (`useFollowColumnPicks`'s `follow`); a lost column clears it. */
  follow: (follow: (col: number) => number | null) => void;
  /** Why the plot's drag / visible range / offers cannot fill the window (the plot's X is not the chosen column). */
  dragDisabled: string | undefined;
  xName: string | undefined;
  /** True when there is no continuous predictor and no window: the section offers rows only. */
  rowsOnly: boolean;
}

export function useFitModelRange(
  active: Dataset | null, terms: number[][], responseCol: number,
  kindOf: (col: number) => "continuous" | "nominal", labelOf: (col: number) => string,
): FitModelRangeState {
  const selection = useAnalysisSelection((s) => toolSelectionOf(s, TOOL));
  const updateItem = useAnalysisSelection((s) => s.updateItem);
  const pending = useFitModelStore((s) => s.pendingRangeColumn);
  const setPending = useFitModelStore((s) => s.setPendingRangeColumn);
  const plotXKey = useApp((s) => s.xKey);
  const id = active?.id ?? null;
  const item = id ? selection?.items.find((entry) => entry.datasetId === id) ?? null : null;

  const indexes = useMemo(
    () => modelColumns(terms).filter((c) => c !== responseCol && !isTextKey(c) && kindOf(c) === "continuous"),
    [kindOf, responseCol, terms],
  );
  const options = useMemo(() => indexes.map((index) => ({ index, label: labelOf(index) })), [indexes, labelOf]);

  const windowSet = !!item?.range;
  const stamped = item?.rangeCol; // undefined: a slot that has no column yet
  const known = typeof stamped === "number" && indexes.includes(stamped);
  const col = known ? stamped : windowSet ? null : indexes[0] ?? null;

  // Stamp the column. A window's column is only ever set with the window (the picker, or the reopened result's own).
  useEffect(() => {
    if (!id || !item) return;
    if (item.range) {
      if (pending && pending.datasetId === id && pending.lo === item.range.lo && pending.hi === item.range.hi) {
        updateItem(id, { rangeCol: pending.col }, TOOL);
        setPending(null);
      }
      return;
    }
    if (item.rangeCol !== col) updateItem(id, { rangeCol: col }, TOOL);
  }, [col, id, item, pending, setPending, updateItem]);
  // A reopen that never landed (the tool closed first) must not stamp the next window that happens to match.
  useEffect(() => () => setPending(null), [setPending]);

  const pick = useCallback((next: number) => {
    if (id && next !== item?.rangeCol) updateItem(id, { rangeCol: next, range: null }, TOOL);
  }, [id, item?.rangeCol, updateItem]);
  const follow = useCallback((move: (c: number) => number | null) => {
    if (!id || item?.rangeCol === undefined || item.rangeCol === null) return;
    const next = move(item.rangeCol);
    if (next === null) updateItem(id, { rangeCol: null, range: null }, TOOL);
    else if (next !== item.rangeCol) updateItem(id, { rangeCol: next }, TOOL);
  }, [id, item?.rangeCol, updateItem]);

  const shown = windowSet && typeof stamped === "number" ? stamped : col;
  return {
    options, col, xKey: windowSet && known ? stamped : undefined, pick, follow,
    staleLabel: windowSet && !known && typeof stamped === "number" ? labelOf(stamped) : null,
    dragDisabled: active && shown !== null ? plotXMismatch(active, shown, plotXKey) : undefined,
    xName: active && shown !== null ? columnName(active, shown) : undefined,
    rowsOnly: options.length === 0 && !windowSet,
  };
}

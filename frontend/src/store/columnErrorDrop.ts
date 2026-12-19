// Error columns among the worksheet columns dropped on a graph (lib/errorColumnDrop.ts decides; this acts): a column that is
// the Y error of a sibling Y already plotted in the target becomes that curve's error bars (one undo step), anything else
// stays an ordinary curve and the reason is said. Loaded with store/columnGraphDrop.

import { defaultDenseChannels } from "../lib/plotdata";
import { withSymmetricYError } from "../lib/errorRoleEdits";
import { errorDropFor, rolesToEdit } from "../lib/errorColumnDrop";
import { effectiveYError } from "../lib/errorRoles";
import type { Dataset } from "../lib/types";
import { layerCurvesOf } from "./layerContentsApply";
import { pickSeriesYError } from "./pickSeriesYError";
import { toast } from "./toasts";
import { useApp } from "./useApp";

const label = (src: Dataset, c: number): string => src.data.labels[c] ?? `col ${c + 1}`;

export interface ErrorDropResult {
  /** The dropped columns still to add as curves. */
  rest: number[];
  /** Pairs bound as error bars. */
  bound: { err: number; target: number }[];
  /** Why an error column was added as a curve instead. */
  notes: string[];
}

/** Bind the error columns among `cols` (columns of `src`) on the graph `targetId` shows; `same`: that graph is a plain view of `src`. */
export function bindDroppedErrors(targetId: string, src: Dataset, cols: readonly number[], same: boolean): ErrorDropResult {
  const s = useApp.getState();
  const plotted = new Set<number>(
    same
      ? (s.yKeys ?? defaultDenseChannels(src.data, s.xKey))
      : layerCurvesOf(s, targetId).filter((c) => c.datasetId === src.id).map((c) => c.yKey),
  );
  const out: ErrorDropResult = { rest: [], bound: [], notes: [] };
  for (const c of cols) {
    const d = errorDropFor(src, c, plotted);
    if (d.kind === "bind") out.bound.push({ err: c, target: d.target });
    else {
      out.rest.push(c);
      if ("why" in d) out.notes.push(d.why);
    }
  }
  if (out.bound.length === 0) return out;
  // Already drawn as that curve's bars (the import bound it): say so, change nothing.
  const roles = s.datasets.find((d) => d.id === src.id)?.errorRoles;
  const fresh = out.bound.filter(({ err, target }) => effectiveYError(same ? s.errKeys : {}, roles, target) !== err);
  if (fresh.length === 0) {
    toast(`${out.bound.map(({ err, target }) => `${label(src, err)} is already the error bars of ${label(src, target)}`).join(", ")}`, "info");
    return out;
  }
  const before = useApp.getState().history.at(-1)?.seq ?? -1;
  for (const { err, target } of out.bound) {
    if (same) pickSeriesYError(src.id, target, err);
    else useApp.getState().setErrorRoles(src.id, withSymmetricYError(rolesToEdit(useApp.getState().datasets.find((d) => d.id === src.id) ?? src), target, err));
  }
  // one undo step for the drop
  useApp.setState((st) => {
    const i = st.history.findIndex((e) => e.seq > before);
    return i < 0 ? {} : { history: [...st.history.slice(0, i), { ...st.history[i], label: "bind error columns" }] };
  });
  const what = out.bound.map(({ err, target }) => `${label(src, err)} as error bars of ${label(src, target)}`).join(", ");
  toast(`Bound ${what}`, "ok", { action: { label: "Undo", onClick: () => useApp.getState().undo() } });
  return out;
}

/** Say why error columns were added as curves. */
export function noteErrorCurves(notes: readonly string[]): void {
  if (notes.length > 0) toast(`Added as ${notes.length === 1 ? "a curve" : "curves"}: ${notes.join("; ")}`, "info");
}

// Set / clear the sampling interval of a worksheet's X (lib/samplingInterval.ts), and keep it true afterwards. One undo step each.
// The X values are written into the stored X column, so every reader reads the true numbers; the property remembers how.

import { patchColumnProps } from "../lib/columnProps";
import { editRefusalNotice, isRederived } from "../lib/rederivedChecks";
import { cleanInterval, intervalOf, intervalState, intervalTimes, type SamplingInterval } from "../lib/samplingInterval";
import type { Dataset } from "../lib/types";
import { columnTimeKind } from "../lib/columnKind";
import { resolvePendingEdit } from "./pendingEdit";
import { recompute } from "./recompute";
import { useApp } from "./useApp";

/** Write `spec` as the X of worksheet `id` (`null`: forget the interval, the X values stay as they are). False, with the reason in the
 *  status line, when it cannot be set. */
export function setSamplingInterval(id: string, spec: SamplingInterval | null): boolean {
  const get = useApp.getState;
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return false;
  const refuse = (why: string): false => (get().setStatus(`sampling interval not set: ${why}`, "danger"), false);
  if (resolvePendingEdit(get, ds, "setting a sampling interval", () => void setSamplingInterval(id, spec))) return true; // a lazy preview loads first
  if (isRederived(ds)) return refuse(editRefusalNotice(ds));
  if (spec !== null && columnTimeKind(ds, -1)) return refuse("the X column holds dates or times, which a step in plain numbers would replace");
  const iv = spec === null ? undefined : cleanInterval(spec);
  if (spec !== null && !iv) return refuse("the first X and the step must be numbers, and the step cannot be zero");
  get().recordHistory(iv ? "set sampling interval" : "clear sampling interval");
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? withInterval(d, iv) : d)) }));
  get().touchDataset(id);
  ensureIntervalSync();
  return true;
}

/** `d` with its X written from `iv` (and its unit and name, when given) and its formulas, which may read X, calculated again; or with
 *  the property removed. */
function withInterval(d: Dataset, iv: SamplingInterval | undefined): Dataset {
  const columnProps = patchColumnProps(d.columnProps, -1, { interval: iv });
  if (!iv) return { ...d, columnProps };
  const metadata = { ...d.data.metadata, ...(iv.unit ? { x_column_unit: iv.unit } : {}), ...(iv.name ? { x_column_name: iv.name } : {}) };
  return recompute({ ...d, columnProps, data: { ...d.data, time: intervalTimes(d.data.time.length, iv), metadata } });
}

let installed = false;
const seen = new Map<string, readonly number[]>(); // the X each sheet with an interval had when it was last looked at

/** Keep intervals true under row edits: rows inserted or deleted write the interval again over the new rows (the first X stays);
 *  a sort (the same X in another order) or other X values (typed, pasted, read again from the file) drop it, with the reason in the
 *  status line. A sheet seen for the first time (a project just opened) is never written to: an X that no longer fits only loses the
 *  note. Installed once, when the first interval is set or shown. */
export function ensureIntervalSync(): void {
  if (installed) return;
  installed = true;
  const note = (): void => {
    const s = useApp.getState();
    const next = s.datasets.map((d) => {
      const iv = intervalOf(d);
      if (!iv) {
        seen.delete(d.id);
        return d;
      }
      const before = seen.get(d.id);
      if (before === d.data.time) return d; // an edit elsewhere: nothing to look at
      seen.set(d.id, d.data.time);
      const state = intervalState(d.data.time, iv, before?.length ?? d.data.time.length);
      if (state === "kept") return d;
      if (state === "rows") return withInterval(d, iv);
      const why = state === "sorted" ? "the sampling interval was dropped: a sorted worksheet has no sampling order" : "the sampling interval was dropped: the X column holds other values now";
      queueMicrotask(() => useApp.getState().setStatus(`${useApp.getState().status}; ${why}`, "warn")); // after the edit that caused it has said its own line
      return { ...d, columnProps: patchColumnProps(d.columnProps, -1, { interval: undefined }) };
    });
    if (next.some((d, i) => d !== s.datasets[i])) useApp.setState({ datasets: next });
  };
  useApp.subscribe((s, prev) => { if (s.datasets !== prev.datasets) note(); });
  note();
}

// Worksheet Hide rows / Show all rows / Freeze rows (W27, W31), each ONE undo step with a status line. View only:
// no number changes, so there is no `touchDataset`; only the hidden-rows sidecar and `Dataset.frozenRows` move
// (lib/cellMask.ts). Loaded with the worksheet pane (a lazy chunk).

import { hiddenRowSet, MAX_FROZEN_ROWS, withHiddenRows } from "../lib/cellMask";
import { useApp } from "./useApp";

const get = useApp.getState;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Hide source rows `rows`. They stay in the data, in every plot, fit, statistic and export. */
export function hideRows(id: string, rows: readonly number[]): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  const data = withHiddenRows(ds.data, rows, true);
  if (data === ds.data) return;
  const hidden = hiddenRowSet(data.metadata).size;
  get().recordHistory("hide rows");
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data } : d)) }));
  get().setStatus(`hid ${plural(hiddenRowSet(data.metadata).size - hiddenRowSet(ds.data.metadata).size, "row")} — view only, still plotted, fitted and exported (${hidden} hidden)`);
}

/** Show every hidden row again, or just `rows`. */
export function showRows(id: string, rows?: readonly number[]): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  const was = hiddenRowSet(ds.data.metadata);
  const data = withHiddenRows(ds.data, rows ?? was, false);
  if (data === ds.data) return;
  get().recordHistory("show rows");
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, data } : d)) }));
  const left = hiddenRowSet(data.metadata).size;
  get().setStatus(`showed ${plural(was.size - left, "row")}${left ? ` (${left} still hidden)` : ""}`);
}

/** Freeze the first `count` display rows (0 unfreezes): they stay in view while the rest scroll. */
export function setFrozenRows(id: string, count: number): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  const n = Math.max(0, Math.min(Math.floor(count), MAX_FROZEN_ROWS, ds.data.time.length));
  if (n === (ds.frozenRows ?? 0)) return;
  get().recordHistory(n ? "freeze rows" : "unfreeze rows");
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, frozenRows: n || undefined } : d)) }));
  get().setStatus(n ? `froze the first ${plural(n, "row")}` : "unfroze rows");
}

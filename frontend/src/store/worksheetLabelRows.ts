// Which label rows a worksheet shows and in what order (lib/labelRowsView.ts), each change ONE undo step. View only: no
// number changes, so there is no `touchDataset`. Loaded with the worksheet pane (a lazy chunk).

import { availableLabelRows, defaultLabelKeys, shownLabelRows } from "../lib/labelRowsView";
import { useApp } from "./useApp";

const get = useApp.getState;

/** Replace the shown rows by `keys` (`null` returns to the default view). Unknown keys are dropped. */
export function setLabelRows(id: string, keys: readonly string[] | null, label = "label rows"): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  let next: string[] | undefined;
  if (keys) {
    const known = new Set(availableLabelRows(ds).map((r) => r.key));
    next = [...new Set(keys)].filter((k) => known.has(k));
  }
  if (JSON.stringify(next ?? null) === JSON.stringify(ds.labelRows ?? null)) return;
  get().recordHistory(label);
  useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === id ? { ...d, labelRows: next } : d)) }));
  get().setStatus(next ? `label rows: ${next.length} shown` : "label rows: the default view");
}

/** Show or hide one row; the first change starts from the rows the default view shows. A newly shown row goes last. */
export function toggleLabelRow(id: string, key: string): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  const cur = ds.labelRows ? shownLabelRows(ds).rows.map((r) => r.key) : defaultLabelKeys(ds);
  setLabelRows(id, cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key], "show or hide a label row");
}

/** Move a shown line row one place up or down among the line rows (the long name and the units keep their places). */
export function moveLabelRow(id: string, key: string, by: -1 | 1): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  const cur = ds.labelRows ? shownLabelRows(ds).rows.map((r) => r.key) : defaultLabelKeys(ds);
  const line = new Set(availableLabelRows(ds).filter((r) => r.placement === "line").map((r) => r.key));
  const slots = cur.flatMap((k, i) => (line.has(k) ? [i] : []));
  const at = slots.findIndex((i) => cur[i] === key);
  const to = at + by;
  if (at < 0 || to < 0 || to >= slots.length) return;
  const next = [...cur];
  [next[slots[at]], next[slots[to]]] = [next[slots[to]], next[slots[at]]];
  setLabelRows(id, next, "move a label row");
}

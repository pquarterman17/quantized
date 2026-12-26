// Format... > Date / Time of day / Month / Weekday: set the column format and, when the user named what the numbers
// are (or the column was text), convert the stored numbers, as ONE undo step. The plan is worked out by
// lib/columnTimePlan.ts; this writes it. Loaded with the worksheet pane (a lazy chunk), never at first paint.

import { keptRefusal } from "../lib/columnFormulas";
import { patchColumnProps, type NumberFormat } from "../lib/columnProps";
import type { TimeFormatPlan } from "../lib/columnTimePlan";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { resolvePendingEdit } from "./pendingEdit";
import { recompute } from "./recompute";
import { useApp } from "./useApp";
import { setColumnFormat } from "./worksheetColumns";

const get = useApp.getState;

export function applyColumnTimeFormat(id: string, cols: readonly number[], format: NumberFormat, plan: TimeFormatPlan): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  if (isRederived(ds)) return void get().setStatus(editRefusalNotice(ds));
  if (resolvePendingEdit(get, ds, "formatting a column", () => applyColumnTimeFormat(id, cols, format, plan))) return;
  const targets = cols.filter((c) => c >= -1 && c < ds.data.labels.length);
  if (targets.length === 0) return;
  if (plan.edits.length === 0 && plan.texts.length === 0) return setColumnFormat(id, targets, format);
  const keptWhy = keptRefusal(ds, targets, "converting its values");
  if (keptWhy) return void get().setStatus(keptWhy, "danger");
  get().recordHistory("format column");
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) => {
      if (d.id !== id) return d;
      const time = d.data.time.slice();
      const values = d.data.values.map((r) => r.slice());
      for (const e of plan.edits) {
        if (e.col < 0) time[e.row] = e.value;
        else if (values[e.row]) values[e.row][e.col] = e.value;
      }
      let cat = d.data.cat_levels;
      for (const t of plan.texts) {
        t.cells.forEach((v, row) => { if (values[row]) values[row][t.col] = v; });
        if (cat) {
          const { [t.col]: _gone, ...rest } = cat; // the column is numbers now: no level table
          cat = Object.keys(rest).length ? rest : undefined;
        }
      }
      let columnProps = d.columnProps;
      for (const c of targets) columnProps = patchColumnProps(columnProps, c, { format });
      const data = { ...d.data, time, values, cat_levels: cat };
      if (!cat) delete data.cat_levels;
      return recompute({ ...d, data, columnProps, peakTable: undefined });
    }),
  }));
  get().touchDataset(id);
  const converted = plan.edits.length + plan.texts.reduce((n, t) => n + t.cells.length, 0);
  get().setStatus(`column format ${format.pattern} on ${targets.length} column${targets.length === 1 ? "" : "s"}, ${converted} cell${converted === 1 ? "" : "s"} converted — Undo restores them`);
}

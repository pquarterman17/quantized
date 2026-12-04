// What turning columns into a date, time, month or weekday column does to their numbers (the Format dialog's
// conversions), worked out BEFORE anything is written so the dialog can show the first results and list what cannot be
// read. Pure. Three cases per column:
//   - a column of plain numbers: read as the unit the user names (Excel days, Origin day numbers, a fraction of a day…)
//     and converted to the one stored meaning (lib/columnTime.ts); "already right" changes nothing;
//   - a text column (a categorical channel: its levels are the text): every cell is read by the typing parser
//     (lib/columnTimeParse.ts) and the column becomes numbers;
//   - a computed column: its numbers come from its formula, so nothing is converted (the user sets the format and the
//     formula returns the stored meaning: no guessing).
// A cell that cannot be read is never guessed: it is listed with its reason and becomes missing only after a yes.

import { categoricalLevels } from "./categorical";
import type { CellEdit } from "./clipboardGrid";
import { flagKind } from "./columnKind";
import type { ColumnTime, TimeKind } from "./columnTime";
import { type NumberUnit, convertNumber, parseTimeCell } from "./columnTimeParse";
import type { Dataset } from "./types";

export interface Refusal {
  col: number;
  row: number;
  /** The text or number that was refused. */
  shown: string;
  reason: string;
}

export interface TimeFormatPlan {
  /** Numbers rewritten in place (a base column, -1 = X). */
  edits: CellEdit[];
  /** Text columns that become numbers: their new cells (NaN = missing) replace the level codes. */
  texts: { col: number; cells: number[] }[];
  refused: Refusal[];
  /** Set when the choice cannot be applied at all (nothing is written); the sentence says why. */
  problem?: string;
}

/** The kinds a conversion unit applies to. */
export const unitApplies = (kind: TimeKind): boolean => kind === "date" || kind === "time";

export function planTimeFormat(ds: Dataset, cols: readonly number[], ct: ColumnTime, unit: NumberUnit): TimeFormatPlan {
  const kind: TimeKind = ct.kind;
  const plan: TimeFormatPlan = { edits: [], texts: [], refused: [] };
  const { labels } = ds.data;
  const base = labels.length - (ds.formulas?.length ?? 0);
  if (unit !== "as-is" && !unitApplies(kind)) return { ...plan, problem: "the numbers can be converted for a date or a time of day only" };
  for (const col of cols) {
    const name = col < 0 ? "the X column" : `"${labels[col]}"`;
    const flag = flagKind(ds.data.metadata, labels, col);
    if (flag && flag !== kind) return { ...plan, problem: `${name} already holds ${flag === "date" ? "dates" : "times of day"}: choose a pattern of that kind` };
    if (col >= base) {
      if (unit !== "as-is") return { ...plan, problem: `${name} is computed from its formula, so its numbers are not converted: keep "already right", and let the formula return the stored meaning` };
      continue;
    }
    const levels = col >= 0 ? categoricalLevels(ds.data, col) : null;
    const read = (row: number, shown: string, r: ReturnType<typeof parseTimeCell>): number => {
      if ("value" in r) return r.value;
      plan.refused.push({ col, row, shown, reason: r.error });
      return Number.NaN;
    };
    if (levels) {
      const cells = ds.data.values.map((r, row) => {
        const v = r[col];
        if (!Number.isInteger(v) || v < 0 || v >= levels.length) return Number.NaN;
        return read(row, levels[v], parseTimeCell(levels[v], ct));
      });
      plan.texts.push({ col, cells });
      continue;
    }
    if (unit === "as-is") continue;
    const cells = col < 0 ? ds.data.time : ds.data.values.map((r) => r[col]);
    cells.forEach((v, row) => {
      if (!Number.isFinite(v)) return;
      const value = read(row, String(v), convertNumber(v, unit, kind as "date" | "time"));
      plan.edits.push({ row, col, value });
    });
  }
  return plan;
}

/** The first three cells of `col` after `plan`, as stored numbers (for the dialog's preview). */
export function firstResults(ds: Dataset, col: number, plan: TimeFormatPlan): number[] {
  const text = plan.texts.find((t) => t.col === col)?.cells;
  const changed = new Map(plan.edits.filter((e) => e.col === col).map((e) => [e.row, e.value]));
  const out: number[] = [];
  const n = ds.data.time.length;
  for (let row = 0; row < n && out.length < 3; row++) {
    const v = text ? text[row] : changed.has(row) ? changed.get(row)! : col < 0 ? ds.data.time[row] : ds.data.values[row]?.[col];
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

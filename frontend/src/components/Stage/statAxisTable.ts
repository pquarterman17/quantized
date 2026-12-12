// The group table under a category axis on the canvas (plan item 53, S57): the strings come from `lib/axisTable` (the export prints the
// same ones), this file puts them under the boxes. Row names stand right-aligned in the margin left of the plot (clear of the first column); a column is drawn only
// every `step`-th slot when a cell would touch its neighbour (`lib/axisTable.tableStep`, the export's rule too).
import { axisTable, type AxisTable } from "../../lib/axisTable";
import type { BoxStat } from "../../lib/statstage";
import { slotPlan } from "./statRenderSlots";
import type { StatDrawData } from "./statRender";

/** The table a box / violin / strip draw asks for, one column per axis slot (an empty slot: n 0), or null. */
export function tableOfDraw(d: StatDrawData | null): AxisTable | null {
  if (!d || !("marks" in d) || !d.marks?.axisTable?.length) return null;
  if (d.mode !== "box" && d.mode !== "violin" && d.mode !== "strip") return null;
  const boxes: BoxStat[] = ("right" in d && d.right?.trueBoxes.length ? d.right.trueBoxes : d.boxes) ?? []; // a right-hand group's own units (F-967)
  const plan = slotPlan(d.slots, boxes.map((b) => b.label));
  const stats: (BoxStat | null)[] = plan.labels.map(() => null);
  plan.groupSlot.forEach((slot, gi) => {
    if (slot >= 0 && boxes[gi]) stats[slot] = boxes[gi];
  });
  return axisTable(d.marks.axisTable, stats);
}

export interface TablePaint {
  table: AxisTable;
  step: number;
  /** Row height, px. */
  lineH: number;
  /** The top of the first row, px below the plot's bottom edge. */
  top: number;
}

/** Draw the table's rows: names in the left margin, one cell under each drawn slot. Returns false (nothing drawn) when the row names do not fit the margin. */
export function drawAxisTable(
  ctx: CanvasRenderingContext2D, rect: { x: number; y: number; w: number; h: number }, slots: readonly { cx: number }[], p: TablePaint, ink: string, muted: string,
): boolean {
  const nameW = Math.max(...p.table.rows.map((r) => ctx.measureText(r.label).width));
  // the first column's widest cell may reach left of the plot's edge: the names stand clear of it
  const firstW = Math.max(...p.table.rows.map((r) => ctx.measureText(r.cells[0] ?? "").width));
  const overhang = Math.max(0, firstW / 2 - (slots[0]?.cx ?? 0) * rect.w);
  const nameX = rect.x - 6 - overhang;
  if (nameW + 6 + overhang > rect.x) return false;
  const bottom = rect.y + rect.h;
  ctx.textBaseline = "top";
  p.table.rows.forEach((row, k) => {
    const y = bottom + p.top + k * p.lineH;
    ctx.fillStyle = muted;
    ctx.textAlign = "right";
    ctx.fillText(row.label, nameX, y);
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    row.cells.forEach((cell, i) => {
      if (i % p.step === 0 && slots[i]) ctx.fillText(cell, rect.x + slots[i].cx * rect.w, y);
    });
  });
  return true;
}

/** Put the draw's group table on the export's `axis_style` (nothing when the draw has none, or the request has no axis style). */
export function withTable(style: { table?: AxisTable } | null | undefined, d: StatDrawData | null): void {
  const table = tableOfDraw(d);
  if (style && table) style.table = table;
}

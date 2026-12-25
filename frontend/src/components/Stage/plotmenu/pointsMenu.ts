// The rows that act on picked points: the brushed selection, the Select rows
// box and the masked rows. They go in one "Points" submenu, listed only when
// there is something to act on.

import type { ContextMenuItem } from "../../overlays/ContextMenu";
import { fmtNum } from "../../../lib/format";
import type { PlotMenuContext } from "../../../lib/plotMenu";

/** Whether there is a brushed selection, a slice box or an excluded row. */
export function hasPickedPoints(ctx: PlotMenuContext): boolean {
  const m = ctx.pointMask;
  return !!ctx.sliceItems?.length || !!(m && (m.selected > 0 || m.excluded > 0));
}

export function peakRangeRow(ctx: PlotMenuContext): ContextMenuItem {
  const r = ctx.peakRange;
  return {
    label: "Fit peaks in this range",
    run: ctx.fitPeakRange,
    disabled: !r,
    title: r ? `Peak analyzer on ${fmtNum(r.lo)} – ${fmtNum(r.hi)} (the ${r.source})` : "Select an x-range first: the Gadget, ∫ or Select rows tool.",
  };
}

export function pointRows(ctx: PlotMenuContext): ContextMenuItem[] {
  const m = ctx.pointMask;
  const out: ContextMenuItem[] = [];
  if (m && m.selected > 0) {
    out.push({ label: `Exclude selected points (${m.selected})`, run: m.exclude, disabled: m.excludedSelected >= m.selected, title: m.excludedSelected >= m.selected ? "They are all excluded already." : undefined });
    out.push({ label: "Include selected points", run: m.include, disabled: m.excludedSelected === 0, title: m.excludedSelected === 0 ? "None of them is excluded." : undefined });
  }
  if (m && m.excluded > 0) out.push({ label: `Include all points (${m.excluded})`, run: m.includeAll });
  if (ctx.sliceItems?.length) out.push(...ctx.sliceItems);
  return out;
}

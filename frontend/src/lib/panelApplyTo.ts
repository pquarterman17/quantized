// "Apply to: this panel / this row / this column / all panels" of a scoped popup (docs/panels_own_contract.md, section 5): the fields
// the user changed in the session, copied onto the other panels' own views, each as an override only where it differs from that
// panel's import. Pure: views in, views out. Only the lazy popup chunk imports it.

import type { SpatialPanel } from "./multipanel";
import { PANEL_FMT_KEYS, sharedXRun, type PanelFmt, type PanelView } from "./panelViews";
import type { PanelCtx } from "./panelScope";
import { BLANK_TITLE } from "./sharedAxisTitle";

export type ApplyTo = "panel" | "row" | "col" | "all";
export const APPLY_TO: { value: ApplyTo; label: string }[] = [
  { value: "panel", label: "This panel" }, { value: "row", label: "This row" }, { value: "col", label: "This column" }, { value: "all", label: "All panels" },
];

const TOP = ["xLim", "yLim", "xLog", "yLog", "xStep", "yStep", "xAxisLabel", "yAxisLabel", "showGrid"] as const;
const X_RANGE: ReadonlySet<string> = new Set(["xLim", "xLog", "xStep"]);
/** What a statistics panel or a panel whose X axis another panel draws cannot show. */
const X_TEXT = (p: string): boolean => p === "xAxisLabel" || p.startsWith("fmt.x.");
const round12 = (_k: string, v: unknown): unknown => (typeof v === "number" && Number.isFinite(v) ? Number(v.toPrecision(12)) : v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a, round12) === JSON.stringify(b, round12);

/** The field paths whose value differs between two views: "xLim", "fmt.y.digits", ... */
export function changedPaths(before: PanelView, after: PanelView): string[] {
  const out: string[] = TOP.filter((k) => !same(before[k], after[k]));
  for (const a of ["x", "y"] as const) for (const k of PANEL_FMT_KEYS) if (!same(before.fmt?.[a]?.[k], after.fmt?.[a]?.[k])) out.push(`fmt.${a}.${k}`);
  return out;
}

/** The panels (indices, never `index` itself) that "Apply to" reaches: insets and statistics panels take only "this panel". */
export function applyTargets(ctx: PanelCtx, to: ApplyTo): number[] {
  if (to === "panel" || ctx.base.inset || ctx.base.stat) return [];
  const me = ctx.base;
  return ctx.all.flatMap((p, i) => (i === ctx.index || p.base.inset || p.base.stat ? [] : to === "all" || (to === "row" ? p.base.row === me.row : p.base.col === me.col) ? [i] : []));
}

const titleOf = (t: string | null | undefined): string => (t === null ? BLANK_TITLE : t ?? "");

/** `own` (a target panel's view) with the changed `paths` of `after` copied in; a value that is the target's import value is no override. */
export function copyPaths(ctx: PanelCtx, index: number, own: PanelView, after: PanelView, paths: readonly string[]): PanelView {
  const b: SpatialPanel = ctx.all[index].base;
  const out: PanelView = { ...own, ...(own.fmt ? { fmt: { x: own.fmt.x && { ...own.fmt.x }, y: own.fmt.y && { ...own.fmt.y } } } : {}) };
  const rec = out as Record<string, unknown>;
  for (const p of paths) {
    if (p.startsWith("fmt.")) {
      const [, a, k] = p.split(".") as ["fmt", "x" | "y", keyof PanelFmt];
      const v = after.fmt?.[a]?.[k];
      const imp = ({ ...ctx.pageFmt[a], ...b.fmt?.[a] } as Record<string, unknown>)[k];
      const mine: PanelFmt = { ...(out.fmt?.[a] ?? {}) };
      if (v === undefined || (v === null ? imp === undefined : same(v, imp))) delete mine[k];
      else mine[k] = v;
      out.fmt = { ...out.fmt, [a]: Object.keys(mine).length ? mine : undefined };
      if (!out.fmt[a]) delete out.fmt[a];
      if (!Object.keys(out.fmt).length) delete out.fmt;
      continue;
    }
    const v = (after as Record<string, unknown>)[p];
    const imp = p === "xAxisLabel" ? titleOf(b.xAxisLabel) : p === "yAxisLabel" ? titleOf(b.yAxisLabel) : p === "showGrid" ? ctx.pageGrid : (b as unknown as Record<string, unknown>)[p] ?? undefined;
    if (v === undefined || same(v, imp)) delete rec[p];
    else rec[p] = v;
  }
  return out;
}

/** The views of every panel an Apply reaches, keyed: the targets of `to` take every changed path; a panel that draws one X axis with a
 *  panel that took an X range, scale or step takes it too (a flush stack stays one axis); a panel that does not draw its own X title or
 *  number format (its axis is drawn below) skips those. `skipped` counts the panels that took less than everything. */
export function applyEntries(ctx: PanelCtx, to: ApplyTo, own: PanelView, before: PanelView): { entries: Record<string, PanelView>; skipped: number } {
  const paths = changedPaths(before, own);
  const entries: Record<string, PanelView> = {};
  if (!paths.length) return { entries, skipped: 0 };
  const hit = new Map<number, readonly string[]>();
  const shared = (i: number) => new Set(suppressed(ctx, i));
  for (const i of applyTargets(ctx, to)) hit.set(i, shared(i).size ? paths.filter((p) => !X_TEXT(p)) : paths);
  const xr = paths.filter((p) => X_RANGE.has(p));
  for (const i of [ctx.index, ...hit.keys()]) {
    if (!xr.length) break;
    for (const j of sharedXRun(ctx.resolved, i)) if (j !== ctx.index && !hit.has(j) && !ctx.all[j].base.stat) hit.set(j, xr);
  }
  let skipped = 0;
  for (const [i, ps] of hit) {
    if (ps.length < paths.length) skipped++;
    entries[ctx.all[i].key] = copyPaths(ctx, i, ctx.all[i].own ?? {}, own, ps);
  }
  return { entries, skipped };
}

/** The panels whose X numbers and title are drawn by the panel below them (one entry when this one is such a panel). */
function suppressed(ctx: PanelCtx, i: number): number[] {
  const run = sharedXRun(ctx.resolved, i);
  return run[run.length - 1] === i ? [] : [i];
}

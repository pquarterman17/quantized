// The write side of the Axis popup opened ON ONE PANEL (docs/panels_own_contract.md, sections 3 and 4). It writes ONLY the
// fields the user changed in that session, and a field set back to the import's own value is taken out of the override: an
// override never freezes the other import values, and "Reset this panel" has one meaning (every field back to the import).
// Lazy: the popup chunk is the only importer.

import type { AxisId } from "../store/figureDialogs";
import { setPanelViews } from "../store/panelViewSet";
import { useApp } from "../store/useApp";
import { axisDraft, axisDraftErrors, axisPatch, otherAxisKind, type AxisDraft } from "./axisDialogModel";
import type { AxisFormat } from "./axisFormat";
import { applyEntries, type ApplyTo } from "./panelApplyTo";
import { linkErrors, linksEdited, withLinks, type LinkDrafts } from "./panelLinkEdit";
import { panelContext, type PanelCtx } from "./panelScope";
import { PANEL_FMT_KEYS, type PanelFmt, type PanelFmtKey, type PanelView } from "./panelViews";

export type PanelAxisDrafts = Partial<Record<"x" | "y", AxisDraft>>;
const AXES: readonly ("x" | "y")[] = ["x", "y"];
const NAMES = { x: "X axis", y: "Y axis" } as const;

/** The draft fields a panel takes, and the tick-format keys each one decides. */
const FMT_OF: Partial<Record<keyof AxisDraft, readonly PanelFmtKey[]>> = {
  mode: ["mode", "thousands", "percent", "pattern"], digits: ["digits"], divide: ["divide", "divideMark"], prefix: ["prefix"], suffix: ["suffix"],
  minor: ["minor"], size: ["size"], numLook: ["thousands", "percent", "pattern"], pattern: ["thousands", "percent", "pattern"],
};
const OTHER = ["scale", "from", "to", "increment", "title", "titleShow"] as const;
export const PANEL_DRAFT_KEYS: ReadonlySet<string> = new Set([...OTHER, ...Object.keys(FMT_OF)]);

const SHARED_X = "This panel shares its X axis with the panel below, which draws the title and the numbers: set them on the bottom panel of the run.";
const FOLLOWS_PAGE = "An imported panel takes this from the page";

/** Why a draft field cannot be edited on a panel (null = it can). */
export function panelAxisWhy(k: string, axis: AxisId, ctx: PanelCtx | null): string | null {
  if (!PANEL_DRAFT_KEYS.has(k)) return `${FOLLOWS_PAGE}: set it on the page's Axis popup.`;
  if (axis === "x" && ctx?.sharesX && k !== "scale" && k !== "from" && k !== "to" && k !== "increment") return SHARED_X;
  return null;
}

const changed = (d: AxisDraft, d0: AxisDraft): (keyof AxisDraft)[] => (Object.keys(d) as (keyof AxisDraft)[]).filter((k) => PANEL_DRAFT_KEYS.has(k) && JSON.stringify(d[k]) !== JSON.stringify(d0[k]));

/** The axes whose draft differs from the panel as drawn. */
export function panelEditedAxes(drafts: PanelAxisDrafts, ctx: PanelCtx): ("x" | "y")[] {
  return AXES.filter((a) => drafts[a] && changed(drafts[a] as AxisDraft, axisDraft(ctx.view, a)).length > 0);
}

/** Why an edited draft cannot be applied, each message prefixed with its axis. */
export function panelAxisErrors(drafts: PanelAxisDrafts, ctx: PanelCtx): string[] {
  return panelEditedAxes(drafts, ctx).flatMap((a) => {
    const d = drafts[a] as AxisDraft;
    const msgs = axisDraftErrors(d, a, otherAxisKind(ctx.view, a));
    const lo = Number(d.from);
    const hi = Number(d.to);
    const some = d.from.trim() !== "" || d.to.trim() !== "";
    if (some && (d.from.trim() === "" || d.to.trim() === "")) msgs.push("Give both limits, or clear both to go back to Origin's range.");
    else if (some && Number.isFinite(lo) && Number.isFinite(hi) && lo >= hi && lo !== hi) msgs.push("From must be less than To on an imported panel.");
    return msgs.map((m) => `${NAMES[a]}: ${m}`);
  });
}

/** Equal to 12 digits: what the popup shows and what the import decoded are the same number. */
const round12 = (_k: string, v: unknown): unknown => (typeof v === "number" && Number.isFinite(v) ? Number(v.toPrecision(12)) : v);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a, round12) === JSON.stringify(b, round12);

/** The override after this session's edits of axis `a`: each changed field written, or taken out when it is the import's value. */
function editAxis(own: PanelView, a: "x" | "y", d: AxisDraft, ctx: PanelCtx): PanelView {
  const d0 = axisDraft(ctx.view, a);
  const ch = changed(d, d0);
  const out: PanelView = { ...own, ...(own.fmt ? { fmt: { ...own.fmt } } : {}) };
  const set = <K extends keyof PanelView>(k: K, v: PanelView[K] | undefined, baseV: PanelView[K] | undefined) => {
    if (v === undefined || same(v, baseV)) delete out[k];
    else out[k] = v;
  };
  const eff: AxisDraft = { ...d0, ...Object.fromEntries(ch.map((k) => [k, d[k]])) } as AxisDraft;
  const patch = axisPatch(ctx.view, a, eff);
  const b = ctx.base;
  const kx = (x: string, y: string) => (a === "x" ? x : y) as keyof PanelView;
  if (ch.includes("scale")) set(kx("xLog", "yLog"), patch[a === "x" ? "xScale" : "yScale"] === "log", a === "x" ? b.xLog : b.yLog);
  if (ch.includes("from") || ch.includes("to")) {
    // a limit the user did not touch keeps the panel's own number, never its rounded text
    const cur = (a === "x" ? ctx.shown.xLim : ctx.shown.yLim);
    const lo = ch.includes("from") ? Number(d.from) : cur[0];
    const hi = ch.includes("to") ? Number(d.to) : cur[1];
    const blank = d.from.trim() === "" && d.to.trim() === "";
    set(kx("xLim", "yLim"), blank ? undefined : ([lo, hi] as [number, number]), a === "x" ? b.xLim : b.yLim);
  }
  if (ch.includes("increment")) set(kx("xStep", "yStep"), d.increment.trim() === "" ? undefined : Number(d.increment), (a === "x" ? b.xStep : b.yStep) ?? undefined);
  if (ch.includes("title") || ch.includes("titleShow")) {
    const text = (a === "x" ? patch.xAxisLabel : patch.yAxisLabel) ?? (a === "x" ? ctx.view.xAxisLabel : ctx.view.yAxisLabel) ?? "";
    const baseText = (a === "x" ? ctx.baseView.xAxisLabel : ctx.baseView.yAxisLabel) ?? "";
    set(kx("xAxisLabel", "yAxisLabel"), text, baseText);
  }
  const keys = new Set(ch.flatMap((k) => FMT_OF[k] ?? []));
  if (keys.size) {
    const newFmt = (a === "x" ? patch.xFmt : patch.yFmt) as AxisFormat;
    const importFmt = { ...ctx.pageFmt[a], ...b.fmt?.[a] } as Record<string, unknown>;
    const mine: PanelFmt = { ...(out.fmt?.[a] ?? {}) };
    for (const k of PANEL_FMT_KEYS) {
      if (!keys.has(k)) continue;
      const v = (newFmt as unknown as Record<string, unknown>)[k];
      if (same(v, importFmt[k])) delete mine[k];
      else mine[k] = (v === undefined ? null : v) as PanelFmt[PanelFmtKey];
    }
    const fmt = { ...out.fmt, [a]: Object.keys(mine).length ? mine : undefined };
    if (!fmt.x) delete fmt.x;
    if (!fmt.y) delete fmt.y;
    if (Object.keys(fmt).length) out.fmt = fmt;
    else delete out.fmt;
  }
  return out;
}

/** The popup's draft of axis `a` of the panel as it is NOW in the store (what a fresh popup would show), or null when the panel is gone. */
export function currentPanelDraft(key: string, a: "x" | "y"): AxisDraft | null {
  const ctx = panelContext(useApp.getState(), key);
  return ctx ? axisDraft(ctx.view, a) : null;
}

/** The grid switch of the panel as it is NOW in the store. */
export const currentPanelGrid = (key: string): boolean => panelContext(useApp.getState(), key)?.grid ?? false;

/** Commit every edited axis (and the grid switch) of the panel as ONE write. Nothing edited: nothing changes (no undo entry).
 *  Returns what the user is told, or why it was refused. */
export function commitPanelAxes(key: string, rawDrafts: PanelAxisDrafts, grid: boolean, to: ApplyTo = "panel", links: LinkDrafts = {}): { ok: true; note: string } | { ok: false; reason: string } {
  const ctx = panelContext(useApp.getState(), key);
  if (!ctx) return { ok: false, reason: "this panel is no longer on the page" };
  // A followed axis' From and To show the range it draws (the link sets them): they are not the user's edit, so they are never written.
  const drafts: PanelAxisDrafts = { ...rawDrafts };
  for (const a of ["x", "y"] as const) {
    const init = axisDraft(ctx.view, a);
    if (links[a]?.to && drafts[a]) drafts[a] = { ...drafts[a]!, from: init.from, to: init.to };
  }
  const errs = [...panelAxisErrors(drafts, ctx), ...linkErrors(ctx, links)];
  if (errs.length) return { ok: false, reason: errs[0] };
  const edited = panelEditedAxes(drafts, ctx);
  const gridEdit = grid !== ctx.grid;
  const linkEdit = linksEdited(ctx, links);
  if (!edited.length && !gridEdit && !linkEdit) return { ok: true, note: "" };
  let next: PanelView = { ...(ctx.own ?? {}) };
  for (const a of edited) next = editAxis(next, a, drafts[a] as AxisDraft, ctx);
  if (gridEdit) {
    if (grid === ctx.pageGrid) delete next.showGrid;
    else next.showGrid = grid;
  }
  // The other panels an Apply reaches: the ones "Apply to" names, and the panels that draw one X axis with any panel that takes an X range,
  // scale or step (a flush stack draws its X axis once, below; its numbers would label panels they do not fit).
  const { entries: others, skipped } = applyEntries(ctx, to, next, ctx.own ?? {});
  const entries: Record<string, PanelView | undefined> = { ...others, [key]: next };
  withLinks(ctx, links, entries);
  const wrote = setPanelViews(entries, linkEdit ? "link panel axes" : edited.length === 1 && !gridEdit && !Object.keys(others).length ? `edit panel ${NAMES[edited[0]!].toLowerCase()}` : "edit panel axes");
  if (!wrote.ok) return wrote;
  const log = edited.some((a) => (a === "x" ? next.xLog : next.yLog) === true && (a === "x" ? !ctx.shown.xLog : !ctx.shown.yLog));
  const n = Object.keys(others).length;
  const note = n > 0 && to === "panel" ? `X axis shared by ${n + 1} panels: its range, scale and step were set on all of them` : n > 0 ? `set on ${n + 1} panels${skipped ? `; ${skipped} took only what they can draw` : ""}` : log ? "log axis: a point at or below zero is not drawn, as on a single plot" : "";
  if (note) useApp.getState().setStatus(note);
  return { ok: true, note };
}

// The Axis popup's "Follow panel" row of one panel (docs/panels_own_contract.md, step 3): what it offers, what it refuses and how a
// choice is written into the panels' views. A link of the X axis of a panel that draws one shared X axis with others (a flush stack) is
// written on every panel of that run, so the run stays one axis; a link is never offered to a panel of statistics, to the panel itself, to a
// panel that already follows it (a cycle), or to a panel of the same run. Pure: views in, views out. Lazy (the popup chunk).

import { applyLinks, closesCycle, linkOf, type PanelLink, type PanelLinks } from "./panelLinks";
import type { PanelCtx } from "./panelScope";
import type { PanelView } from "./panelViews";

/** The row as the popup holds it: `to` = the source panel's key, "" = none; factor and offset as typed (blank = 1 and 0). */
export interface LinkDraft { to: string; factor: string; offset: string }
export type LinkDrafts = Partial<Record<"x" | "y", LinkDraft>>;

export const linkDraftOf = (ctx: PanelCtx, a: "x" | "y"): LinkDraft => {
  const l = ctx.own?.links?.[a];
  return { to: l?.to ?? "", factor: l?.factor !== undefined ? String(l.factor) : "", offset: l?.offset !== undefined ? String(l.offset) : "" };
};

/** The panels (indices) this panel's `a` axis could never follow: itself, its run (X), statistics panels. */
const members = (ctx: PanelCtx, a: "x" | "y"): number[] => (a === "x" ? ctx.run.map((r) => r.index) : [ctx.index]);
const linksOfAll = (ctx: PanelCtx): (PanelLinks | undefined)[] => ctx.all.map((p) => p.own?.links);

/** Why panel `i` cannot be the source of this panel's axis `a`, or null. */
export function linkRefusal(ctx: PanelCtx, a: "x" | "y", i: number): string | null {
  const src = ctx.all[i];
  if (!src || src.base.stat) return "A statistics panel has no axis to follow.";
  if (members(ctx, a).includes(i)) return a === "x" && i !== ctx.index ? "These panels already share one X axis." : "A panel cannot follow itself.";
  const keys = ctx.all.map((p) => p.key);
  if (members(ctx, a).some((m) => closesCycle(keys, linksOfAll(ctx), m, a, i))) return `Panel ${i + 1} follows this panel already (a link cannot go round).`;
  return null;
}

/** Why the row as typed cannot be applied (empty = fine). */
export function linkErrors(ctx: PanelCtx, drafts: LinkDrafts): string[] {
  const out: string[] = [];
  for (const a of ["x", "y"] as const) {
    const d = drafts[a];
    if (!d?.to) continue;
    const i = ctx.all.findIndex((p) => p.key === d.to);
    const why = i < 0 ? "that panel is not on this page" : linkRefusal(ctx, a, i);
    if (why) out.push(`${a.toUpperCase()} axis link: ${why}`);
    const f = d.factor.trim() === "" ? 1 : Number(d.factor);
    const o = d.offset.trim() === "" ? 0 : Number(d.offset);
    if (!Number.isFinite(f) || f === 0) out.push(`${a.toUpperCase()} axis link: the factor must be a number other than 0.`);
    if (!Number.isFinite(o)) out.push(`${a.toUpperCase()} axis link: the offset must be a number.`);
  }
  return out;
}

const specOf = (d: LinkDraft): PanelLink | undefined => linkOf({ to: d.to, ...(d.factor.trim() !== "" ? { factor: Number(d.factor) } : {}), ...(d.offset.trim() !== "" ? { offset: Number(d.offset) } : {}) });
const sameSpec = (a: PanelLink | undefined, b: PanelLink | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The range panel `ctx` would draw on `axis` with the row as typed: the followed panel's (through factor and offset), or its own when it
 *  follows nothing (or the row cannot be followed). The popup shows it, disabled, while the panel is chosen. */
export function linkedRange(ctx: PanelCtx, a: "x" | "y", d: LinkDraft): [number, number] {
  const links = ctx.all.map((p) => (p.own?.links ? { ...p.own.links } : undefined));
  const spec = d.to ? specOf(d) : undefined;
  const mine: PanelLinks = { ...links[ctx.index] };
  if (spec) mine[a] = spec;
  else delete mine[a];
  links[ctx.index] = mine;
  const p = applyLinks(ctx.ownResolved, ctx.all.map((q) => q.key), links)[ctx.index];
  return a === "x" ? p.xLim : p.yLim;
}

/** Whether the drafts differ from what the panel holds. */
export const linksEdited = (ctx: PanelCtx, drafts: LinkDrafts): boolean =>
  (["x", "y"] as const).some((a) => drafts[a] && !sameSpec(drafts[a]!.to ? specOf(drafts[a]!) : undefined, ctx.own?.links?.[a]));

/** `entries` with the link edits written: on this panel (and every panel of its shared X axis for X). */
export function withLinks(ctx: PanelCtx, drafts: LinkDrafts, entries: Record<string, PanelView | undefined>): void {
  for (const a of ["x", "y"] as const) {
    const d = drafts[a];
    if (!d) continue;
    const spec = d.to ? specOf(d) : undefined;
    if (sameSpec(spec, ctx.own?.links?.[a])) continue;
    for (const m of members(ctx, a)) {
      const info = ctx.all[m];
      const v: PanelView = { ...(entries[info.key] ?? info.own ?? {}) };
      const links: PanelLinks = { ...v.links };
      if (spec) links[a] = spec; // the panel's own range stays: it comes back when the link goes (the resolver ignores it while it follows)
      else delete links[a];
      if (Object.keys(links).length) v.links = links;
      else delete v.links;
      entries[info.key] = v;
    }
  }
}

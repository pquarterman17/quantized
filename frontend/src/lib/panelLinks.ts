// A panel's X or Y axis linked to another panel of the page (docs/panels_own_contract.md, section 5; step 3): "straight, one to one", or
// the panel's range is `factor * source + offset` of the range the source panel draws. Origin's own layer link (Plot Details > Link Axes
// Scales, https://www.originlab.com/doc/Origin-Help/PD-Dialog-LinkAxesScale-Tab) is "Straight (1 to 1)" or "Custom" with `X1=` and `X2=`
// formulas of the parent's From and To; the linear form here is the same custom link with one formula for both ends.
//
// ONE place resolves a link, `applyLinks`, called by `resolveSpatialViews` (lib/panelViews.ts): the screen, "Export page", a kept window
// and the popup all read the linked range from the panel they are handed. A link whose source panel is not on the page (deleted, rebound,
// re-imported: the key names no panel), is itself, a panel of statistics, or would close a cycle is not applied: the panel keeps its own
// range, never a stale copy. A log panel whose linked range reaches zero keeps its own range as well. Pure: no store, no React.

import type { SpatialPanel } from "./multipanel";

/** One axis' link as saved: the source panel's key, and the optional factor (not 0) and offset. Absent factor = 1, offset = 0. */
export interface PanelLink {
  to: string;
  factor?: number;
  offset?: number;
}
export type PanelLinks = { x?: PanelLink; y?: PanelLink };
/** The link as resolved on a `SpatialPanel`: the source's index on the page. The live zoom keeps the pair in step (`Stage/spatialLinkSync`). */
export interface ResolvedLink {
  to: number;
  factor: number;
  offset: number;
}

const KEY = /^(fig|idx):.{1,200}@.{1,200}$/;
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A saved link, validated where it is read: an entry that is not a key and a usable factor and offset is dropped. */
export function linkOf(raw: unknown): PanelLink | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const { to, factor, offset } = raw as Record<string, unknown>;
  if (typeof to !== "string" || !KEY.test(to)) return undefined;
  if (factor !== undefined && !(fin(factor) && factor !== 0 && Math.abs(factor) <= 1e9)) return undefined;
  if (offset !== undefined && !(fin(offset) && Math.abs(offset) <= 1e12)) return undefined;
  return { to, ...(factor !== undefined && factor !== 1 ? { factor } : {}), ...(offset ? { offset } : {}) };
}

export function linksOf(raw: unknown): PanelLinks | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const x = linkOf((raw as PanelLinks).x);
  const y = linkOf((raw as PanelLinks).y);
  return x || y ? { ...(x ? { x } : {}), ...(y ? { y } : {}) } : undefined;
}

/** Would panel `from` following panel `to` on `axis` close a cycle (`to` follows `from`, directly or through others)? `links[i]` is panel i's links. */
export function closesCycle(keys: readonly string[], links: readonly (PanelLinks | undefined)[], from: number, axis: "x" | "y", to: number): boolean {
  const seen = new Set<number>();
  for (let i: number | undefined = to; i !== undefined && !seen.has(i); ) {
    if (i === from) return true;
    seen.add(i);
    const next: string | undefined = links[i]?.[axis]?.to;
    i = next === undefined ? undefined : keys.indexOf(next) < 0 ? undefined : keys.indexOf(next);
  }
  return false;
}

/** `panels` with each linked axis' range taken from its source (and the resolved link attached). The same array when nothing is linked. */
export function applyLinks(panels: readonly SpatialPanel[], keys: readonly string[], links: readonly (PanelLinks | undefined)[]): readonly SpatialPanel[] {
  if (!links.some((l) => l?.x || l?.y)) return panels;
  const index = new Map(keys.map((k, i) => [k, i] as const));
  const own = (i: number, a: "x" | "y") => (a === "x" ? panels[i].xLim : panels[i].yLim);
  const sourceOf = (i: number, a: "x" | "y"): number | undefined => {
    const l = links[i]?.[a];
    const j = l ? index.get(l.to) : undefined;
    return j === undefined || j === i || panels[j].stat ? undefined : j;
  };
  const range = (i: number, a: "x" | "y", seen: ReadonlySet<number>): [number, number] => {
    const j = sourceOf(i, a);
    const l = links[i]?.[a];
    if (j === undefined || !l || seen.has(j)) return own(i, a);
    const src = range(j, a, new Set([...seen, i]));
    const f = l.factor ?? 1;
    const o = l.offset ?? 0;
    const [p, q] = [f * src[0] + o, f * src[1] + o].sort((u, v) => u - v);
    const log = a === "x" ? panels[i].xLog : panels[i].yLog;
    return p < q && (!log || p > 0) ? [p, q] : own(i, a);
  };
  return panels.map((p, i) => {
    const out: { xLim?: [number, number]; yLim?: [number, number]; links?: { x?: ResolvedLink; y?: ResolvedLink } } = {};
    for (const a of ["x", "y"] as const) {
      const j = sourceOf(i, a);
      const l = links[i]?.[a];
      if (j === undefined || !l || closesCycle(keys, links, i, a, j)) continue;
      out[a === "x" ? "xLim" : "yLim"] = range(i, a, new Set());
      out.links = { ...out.links, [a]: { to: j, factor: l.factor ?? 1, offset: l.offset ?? 0 } };
    }
    return out.links ? { ...p, ...out } : p;
  });
}

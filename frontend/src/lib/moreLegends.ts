// The legends after the first (`PlotView.moreLegends`, plan item 56 P59): one box each, with its own place, title, look and rows. The first
// legend keeps its own fields (`legendXY`, `legendLook`, ...); a row (a curve, by its channel) can be in one box, in both or in none.
// A saved list comes from a file, a copy of a window or an import, so it is read entry by entry when used (never a thrown error, a NaN
// on the canvas or a value the export server would refuse). The screen (`Stage/MoreLegends`) and the export (`moreLegendsWire`) read it
// through `readMoreLegends`, so they cannot disagree about a damaged entry.
import { readLegendLook, type LegendLook } from "./legendLookRead";

export interface MoreLegend {
  id: string;
  /** The box's top-left as fractions of the plot FRAME (x right, y DOWN): the `legendFrameXY` convention, Origin's own. */
  at: [number, number];
  title?: string;
  /** Frame, background, family, text colour, columns, swatch and gap (`hide` / `order` are not used: `rows` is the list). Size, bold and italic follow the first legend's font. */
  look?: LegendLook;
  /** The curves it lists (channels), in the order it lists them. */
  rows: number[];
}

export const MAX_MORE_LEGENDS = 6;
const ID = /^[\w-]{1,40}$/;
const frac = (v: unknown): number | undefined => (typeof v === "number" && v >= -0.5 && v <= 1.5 ? v : undefined);

export function readMoreLegends(raw: unknown): MoreLegend[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: MoreLegend[] = [];
  for (const e of raw) {
    if (out.length >= MAX_MORE_LEGENDS) break;
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const at = Array.isArray(o.at) ? [frac(o.at[0]), frac(o.at[1])] : [];
    const rows = Array.isArray(o.rows) ? [...new Set(o.rows.filter((n): n is number => Number.isInteger(n) && n >= 0))].slice(0, 500) : [];
    if (typeof o.id !== "string" || !ID.test(o.id) || seen.has(o.id) || at[0] === undefined || at[1] === undefined) continue;
    seen.add(o.id);
    const look = readLegendLook({ ...(o.look as object), hide: undefined, order: undefined });
    const title = typeof o.title === "string" && o.title.trim() && o.title.length <= 200 ? o.title : undefined;
    out.push({ id: o.id, at: [at[0], at[1]], ...(title ? { title } : {}), ...(look ? { look } : {}), rows });
  }
  return out;
}

/** An id no legend of `list` has. */
export function freshLegendId(list: readonly MoreLegend[]): string {
  for (let n = list.length + 1; ; n++) if (!list.some((l) => l.id === `legend${n}`)) return `legend${n}`;
}

/** Where a new box goes: the plot frame's top left, each further box a little lower. */
export const newLegendAt = (n: number): [number, number] => [0.04, Math.min(0.04 + 0.2 * n, 0.8)];

/** Why a plot cannot hold a second legend (null: it can): the layouts whose legends are drawn by their own painters. */
export function moreLegendRefusal(s: { statMode?: boolean; polarMode?: boolean; facetKey?: number | null; stackMode?: boolean; breakPanels?: boolean; xFmt?: { breaks?: unknown[]; breakLook?: { one?: boolean } } | null }): string | null {
  if (s.statMode) return "A statistics plot's legend keeps its own layout.";
  if (s.polarMode) return "A polar plot has one legend.";
  if (s.facetKey != null || s.stackMode) return "Panels each keep one legend.";
  if (s.breakPanels) return "Break panels each keep one legend.";
  // a break saved on the axis but drawn as neither panels nor one broken axis draws nothing of its own: no reason to refuse
  if (s.xFmt?.breaks?.length && s.xFmt.breakLook?.one) return "A graph with an axis break has one legend.";
  return null;
}

/** The export's keys of every box after the first (`text_fonts.legend.more`): its place as an axes fraction, title, look and the rows as
 *  positions in the request's own series list. A box with no row that is plotted draws nothing, on screen and in the export. */
export function moreLegendsWire(raw: unknown, plotted: readonly number[], look: (l: LegendLook) => Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of readMoreLegends(raw)) {
    const rows = m.rows.map((c) => plotted.indexOf(c)).filter((i) => i >= 0);
    if (!rows.length) continue;
    out.push({ at: m.at, ...(m.title ? { title: m.title } : {}), ...look(m.look ?? {}), rows });
  }
  return out;
}

// The legend box's own look (`PlotView.legendLook`), and the ONE reader of it. A look comes from a saved file, a template or a pasted
// format, so it is read key by key WHEN USED: a key that is unknown, of the wrong type or out of range is as if absent (never a thrown
// error, never a NaN on the canvas, never a value the export server would refuse). The drawing (`legendLookCss`), the popup's draft and
// the export wire (`legendLookWire`) all read through `readLegendLook`, so they cannot disagree about what a damaged look means.
// Small on purpose: the wire reader is eager. Rows are matched to curves by the curve's own key (its channel), never by position.

export interface LegendLook {
  /** Frame line colour and width (px; 0 = no line). Absent: the legend's own border. */
  frameColor?: string;
  frameWidth?: number;
  /** Background colour and opacity (0 to 1). Absent: the app's light box on screen, nothing in the export. */
  bg?: string;
  bgOpacity?: number;
  /** Columns 1 to 6, or `oneRow`: every row in one line. */
  columns?: number;
  oneRow?: true;
  /** The columns read row by row, as an imported Origin legend's do (matplotlib and a plain box read down each column). */
  byRow?: true;
  family?: string;
  /** Text colour. */
  color?: string;
  /** Swatch length and the gap between rows, in ems of the legend's own text size. */
  swatch?: number;
  gap?: number;
  /** Channels whose row is left out of the box (the curve stays drawn), and the user's own order of the rows (channels). */
  hide?: number[];
  order?: number[];
  /** Colour, size, font and underline spans of a row's text, by the curve's channel: the tagged source (`lib/richSpans.ts`), used
   *  only while its text without the tags is exactly the row's text (a renamed row ignores a stale source). */
  rich?: Record<number, string>;
}

const NUM: Record<string, readonly [number, number]> = { frameWidth: [0, 20], bgOpacity: [0, 1], swatch: [0.5, 10], gap: [0, 3] };
const HEX = /^#[0-9a-f]{6}$/i;

export function readLegendLook(raw: unknown): LegendLook | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k in NUM) if (typeof o[k] === "number" && (o[k] as number) >= NUM[k][0] && (o[k] as number) <= NUM[k][1]) out[k] = o[k];
  for (const k of ["frameColor", "bg", "color"]) if (typeof o[k] === "string" && HEX.test(o[k] as string)) out[k] = o[k];
  const fam = o.family;
  if (typeof fam === "string" && fam.trim() && fam.length <= 120) out.family = fam;
  const c = o.columns;
  if (typeof c === "number" && c >= 1 && c <= 6) out.columns = Math.round(c);
  for (const k of ["oneRow", "byRow"]) if (o[k] === true) out[k] = true;
  for (const k of ["hide", "order"]) {
    const a = Array.isArray(o[k]) ? [...new Set((o[k] as unknown[]).filter((n) => Number.isInteger(n) && (n as number) >= 0))].slice(0, 500) : [];
    if (a.length) out[k] = a;
  }
  const r = Object.entries(o.rich && typeof o.rich === "object" ? o.rich : {}).filter(([k, v]) => /^\d{1,4}$/.test(k) && typeof v === "string" && v.length <= 600).slice(0, 500);
  if (r.length) out.rich = Object.fromEntries(r);
  return Object.keys(out).length ? (out as LegendLook) : undefined;
}

/** The text colour a legend with a background but no text colour of its own gets: black on a light background, white on a dark one (a
 *  theme's light text on a light box, or the export's black on a dark one, would not read). Only where the background is mostly opaque (0.5
 *  and up): a faint one lets the plot show through, and the plot's own ink reads. Screen (`legendLookCss`) and export (`legendLookWire`)
 *  both send it, so they cannot choose differently. */
export function legendAutoText(l: LegendLook): string | undefined {
  if (l.color || !l.bg || (l.bgOpacity ?? 1) < 0.5) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(l.bg!.slice(i, i + 2), 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b! > 140 ? "#000000" : "#ffffff";
}

/** The display positions of the legend's rows, in the order they are listed. `base` is the natural order (a permutation of the
 *  positions; the waterfall's top-first order is one). With no order of the user's own it comes back as it is; with one, the rows
 *  it names (matched by channel, `plotted[i]` for position i) come first and the rest follow in drawing order. */
export function legendRowOrder(look: LegendLook | undefined, plotted: readonly number[], base: readonly number[]): number[] {
  if (!look?.order) return [...base];
  const first = look.order.map((c) => plotted.indexOf(c)).filter((i) => i >= 0);
  return [...first, ...[...base].sort((a, b) => a - b).filter((i) => !first.includes(i))];
}

/** Whether position `i` has no row of its own in the box (the user's tick; an overlay has no channel and is never left out). */
export const legendRowLeftOut = (look: LegendLook | undefined, plotted: readonly number[], i: number): boolean =>
  i < plotted.length && !!look?.hide?.includes(plotted[i]);

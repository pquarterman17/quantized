// An Origin box / violin / strip page's colour legend and its significance stars (F-420 to F-429): what the page SAYS, kept as a rule
// bound to the columns it was written for, never as a copy of text the stage can read live.
//
//  - `legendLabels`: the page's own legend entries ("5 m", "15 m", "25 m"), one per sub-group colour. The stage draws them only while
//    every run of equal comments has exactly that many plotted columns (`statPageMarks.pageLegend`).
//  - `stars`: the page's `***` notes (anchor `tc` / `bc`) at their data position (x is the box axis: box k sits at x = k, proven by
//    `stat_boxes_at_k`), with the BINDING they were written for: the dataset id and the channel of every box slot in order. A star is a
//    statement about particular boxes, so it is drawn only while the drawn slots are exactly those channels of that dataset.
//  - `legendBind`: what the entries NAME. An entry names columns, not a colour place: the dataset id and, for each channel the page
//    plotted, the entry (colour level) it belonged to at import. The stage colours each box by its column's OWN level and draws the
//    legend only when every drawn column is bound, so a reversed or swapped plot keeps purple for the same data and the legend stays true.
//  - `xBox`: the sheet's X column drawn as a box (Origin plots column A of a sheet as one), bound to the dataset and to the plotted
//    columns it stood between, so another dataset or other picked Y columns do not get it; `xBoxHidden` removes it.
//  - `starsHidden`: the user's switch (the stars stay saved); deleting them removes `stars`.
// Pure; the eager sanitizer keeps `dist2Extra` as a plain object, `cleanDist2Extra` calls these where it is read.

export interface PageStar {
  x: number;
  y: number;
  text: string;
  /** "tc": the star hangs below (x, y); "bc": it stands on it. */
  anchor: "tc" | "bc";
}

export interface StarSet {
  /** The dataset the page was imported on (`Dataset.id`). */
  ds: string;
  /** The channel of every box slot, in slot order (box k is `chs[k - 1]`). */
  chs: number[];
  notes: PageStar[];
}

export interface LegendBind {
  ds: string;
  /** The channels the page plotted (-1: the sheet's X column), and each one's entry index into `legendLabels`. */
  chs: number[];
  levels: number[];
}

export interface XBox {
  ds: string;
  /** Its place among the plotted columns, and the channels it stood between (null: the end of the list). */
  at: number;
  left: number | null;
  right: number | null;
}

const MAX_LABELS = 12;
const MAX_LABEL = 80;
const MAX_SLOTS = 200;
const MAX_NOTES = 400;
/** The marks the importer proves: stars and "ns". Anything else a page holds stays a listed note. */
export const STAR_TEXT = /^(\*{1,4}|n\.?s\.?)$/;

export function cleanLegendLabels(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || v.length < 2 || v.length > MAX_LABELS) return undefined;
  const out = v.map((t) => (typeof t === "string" ? t.trim() : ""));
  return out.every((t) => t !== "" && t.length <= MAX_LABEL) ? out : undefined;
}

/** A saved legend binding: well formed lists of one length, levels within the entries (`labels`), else undefined. */
export function cleanLegendBind(v: unknown, labels: readonly string[] | undefined): LegendBind | undefined {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { ds, chs, levels } = o;
  if (!labels || typeof ds !== "string" || ds === "" || ds.length > 200) return undefined;
  if (!Array.isArray(chs) || !Array.isArray(levels) || chs.length < 2 || chs.length > MAX_SLOTS || levels.length !== chs.length) return undefined;
  const ok = chs.every((c) => Number.isInteger(c) && c >= -1) && new Set(chs).size === chs.length && levels.every((l) => Number.isInteger(l) && l >= 0 && l < labels.length);
  return ok ? { ds, chs: chs as number[], levels: levels as number[] } : undefined;
}

/** A saved X-column box binding, else undefined. */
export function cleanXBox(v: unknown): XBox | undefined {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { ds, at, left, right } = o;
  const chan = (c: unknown) => c === null || (Number.isInteger(c) && (c as number) >= 0);
  if (typeof ds !== "string" || ds === "" || ds.length > 200 || !Number.isInteger(at) || (at as number) < 0 || (at as number) > MAX_SLOTS) return undefined;
  return chan(left) && chan(right) ? { ds, at: at as number, left: left as number | null, right: right as number | null } : undefined;
}

const star = (n: unknown, slots: number): PageStar | null => {
  const o = (typeof n === "object" && n !== null ? n : {}) as Record<string, unknown>;
  const { x, y, text, anchor } = o;
  const ok = typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y);
  if (!ok || x < 0.5 || x > slots + 0.5) return null; // off the box axis: no claim
  if (typeof text !== "string" || !STAR_TEXT.test(text) || (anchor !== "tc" && anchor !== "bc")) return null;
  return { x, y, text, anchor };
};

/** A saved star set, each note kept only when well formed and on the box axis; undefined when nothing is left. */
export function cleanStars(v: unknown): StarSet | undefined {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { ds, chs, notes } = o;
  if (typeof ds !== "string" || ds === "" || ds.length > 200) return undefined;
  if (!Array.isArray(chs) || chs.length < 2 || chs.length > MAX_SLOTS || !chs.every((c) => Number.isInteger(c) && c >= -1)) return undefined;
  if (!Array.isArray(notes) || notes.length > MAX_NOTES) return undefined;
  const kept = notes.map((n) => star(n, chs.length)).filter((n): n is PageStar => n !== null);
  return kept.length ? { ds, chs: chs as number[], notes: kept } : undefined;
}

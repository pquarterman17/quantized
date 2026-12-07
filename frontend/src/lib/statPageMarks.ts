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
//  - Every binding names its columns by their Origin SHORT NAME, which moves with the column when the worksheet inserts, deletes, moves or
//    sorts columns (a saved position would then name another column's data); `channelsOf` finds where each one stands now.
//  - `starsHidden`: the user's switch (the stars stay saved); deleting them removes `stars`.
// Pure; the eager sanitizer keeps `dist2Extra` as a plain object, `cleanDist2Extra` calls these where it is read.

export interface PageStar {
  x: number;
  y: number;
  text: string;
  /** "tc": the star hangs below (x, y); "bc": it stands on it. */
  anchor: "tc" | "bc";
}

/** A significance bracket: two arms from `(x1, y1)` and `(x2, y2)` to the level `bar`, and the bar between them (data units, x on the box axis). */
export interface PageBracket {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bar: number;
}

export interface StarSet {
  /** The dataset the page was imported on (`Dataset.id`). */
  ds: string;
  /** The column of every box slot by its short name, in slot order (box k is `cols[k - 1]`). */
  cols: string[];
  notes: PageStar[];
  /** The page's brackets: a statement about two boxes like a star, so they share its binding, its switch and its notice. */
  brackets?: PageBracket[];
}

export interface LegendBind {
  ds: string;
  /** The columns the page plotted, by short name, and each one's entry index into `legendLabels`. */
  cols: string[];
  levels: number[];
  /** Origin's place for the legend: the box's top-left, data units on the box axis (only with the proven axis range). */
  at?: { x: number; y: number };
}

export interface XBox {
  ds: string;
  /** The X column's short name ("Set As X" on another column takes the box away), its place among the plotted columns, and the columns
   *  it stood between (null: the end of the list). */
  x: string;
  at: number;
  left: string | null;
  right: string | null;
}

const MAX_LABELS = 12;
const MAX_LABEL = 80;
const MAX_NAME = 80;
const MAX_SLOTS = 200;
const MAX_NOTES = 400;
/** The marks the importer proves: stars and "ns". Anything else a page holds stays a listed note. */
export const STAR_TEXT = /^(\*{1,4}|n\.?s\.?)$/;

const isName = (c: unknown): c is string => typeof c === "string" && c !== "" && c.length <= MAX_NAME;
const areNames = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length >= 2 && v.length <= MAX_SLOTS && v.every(isName) && new Set(v).size === v.length;

/** The channel each saved column stands at NOW in a dataset with this metadata (-1: it is the sheet's X column); NaN when the dataset
 *  no longer holds it, or holds the name twice. */
export function channelsOf(metadata: Record<string, unknown> | undefined, cols: readonly string[]): number[] {
  const raw = metadata?.origin_column_names;
  const names = Array.isArray(raw) ? (raw as unknown[]).map(String) : [];
  const x = String(metadata?.x_column_name ?? "");
  return cols.map((c) => {
    if (c === x) return -1;
    const at = names.indexOf(c);
    return at >= 0 && names.lastIndexOf(c) === at ? at : NaN;
  });
}

export function cleanLegendLabels(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || v.length < 2 || v.length > MAX_LABELS) return undefined;
  const out = v.map((t) => (typeof t === "string" ? t.trim() : ""));
  return out.every((t) => t !== "" && t.length <= MAX_LABEL) ? out : undefined;
}

/** A saved legend binding: well formed lists of one length, levels within the entries (`labels`), else undefined. */
export function cleanLegendBind(v: unknown, labels: readonly string[] | undefined): LegendBind | undefined {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { ds, cols, levels } = o;
  if (!labels || typeof ds !== "string" || ds === "" || ds.length > 200) return undefined;
  if (!areNames(cols) || !Array.isArray(levels) || levels.length !== cols.length) return undefined;
  if (!levels.every((l) => Number.isInteger(l) && l >= 0 && l < labels.length)) return undefined;
  const at = (typeof o.at === "object" && o.at !== null ? o.at : {}) as Record<string, unknown>;
  const place = typeof at.x === "number" && typeof at.y === "number" && Number.isFinite(at.x) && Number.isFinite(at.y) ? { at: { x: at.x, y: at.y } } : {};
  return { ds, cols, levels: levels as number[], ...place };
}

/** A saved X-column box binding, else undefined. */
export function cleanXBox(v: unknown): XBox | undefined {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { ds, x, at, left, right } = o;
  const side = (c: unknown): c is string | null => c === null || isName(c);
  if (typeof ds !== "string" || ds === "" || ds.length > 200 || !Number.isInteger(at) || (at as number) < 0 || (at as number) > MAX_SLOTS) return undefined;
  return isName(x) && side(left) && side(right) ? { ds, x, at: at as number, left, right } : undefined;
}

const star = (n: unknown, slots: number): PageStar | null => {
  const o = (typeof n === "object" && n !== null ? n : {}) as Record<string, unknown>;
  const { x, y, text, anchor } = o;
  const ok = typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y);
  if (!ok || x < 0.5 || x > slots + 0.5) return null; // off the box axis: no claim
  if (typeof text !== "string" || !STAR_TEXT.test(text) || (anchor !== "tc" && anchor !== "bc")) return null;
  return { x, y, text, anchor };
};

const bracket = (v: unknown, slots: number): PageBracket | null => {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const n = [o.x1, o.y1, o.x2, o.y2, o.bar];
  if (!n.every((x): x is number => typeof x === "number" && Number.isFinite(x))) return null;
  const [x1, y1, x2, y2, bar] = n;
  return x1 === x2 || [x1, x2].some((x) => x < 0.5 || x > slots + 0.5) ? null : { x1, y1, x2, y2, bar };
};

/** A saved star set, each note kept only when well formed and on the box axis; undefined when nothing is left. */
export function cleanStars(v: unknown): StarSet | undefined {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { ds, cols, notes } = o;
  if (typeof ds !== "string" || ds === "" || ds.length > 200) return undefined;
  if (!areNames(cols)) return undefined;
  if (!Array.isArray(notes) || notes.length > MAX_NOTES) return undefined;
  const kept = notes.map((n) => star(n, cols.length)).filter((n): n is PageStar => n !== null);
  const brackets = (Array.isArray(o.brackets) && o.brackets.length <= MAX_NOTES ? o.brackets : []).map((v) => bracket(v, cols.length)).filter((v): v is PageBracket => v !== null);
  return kept.length || brackets.length ? { ds, cols, notes: kept, ...(brackets.length ? { brackets } : {}) } : undefined;
}

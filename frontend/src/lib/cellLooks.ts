// Cell looks (W21, W29): fill colour, font colour, bold, italic and alignment of worksheet cells, columns and rows.
//
// STORED as a sparse sidecar under the private metadata key `CELL_LOOKS_KEY` (`lib/rowSidecars.ts`), shaped like the
// cell notes: `{ [channel]: { [row | "*"]: look } }`.
//   - a CELL look is `side[col][row]` (`col` a channel index, -1 is X, `row` a SOURCE row);
//   - a whole-COLUMN look is ONE record, `side[col]["*"]`, however many rows the column has;
//   - a ROW look is `side["-3"][row]`, one record per row (the pseudo-channel -3 never moves with a column change).
// Rows follow the one slicer (`sliceRowSidecars`: sort, filter-extract, insert, delete, move, paste growth, split,
// duplicate), columns follow `remapDatasetChannels`, transpose and stack carry them (`lib/looksReshape.ts`), so no
// row or column operation has a call site of its own for looks.
//
// WHAT SHOWS. Field by field: the cell's own record, else its row's, else its column's. The explicit act wins: setting
// a field on a column or row removes that field from the cell records inside it, so "colour this column red" paints
// the cells that were painted blue before. A conditional format (`Dataset.cellRules`) draws OVER a look: the tint
// replaces the fill, the font colour, bold, italic and alignment still show.
//
// Colours are NAMES of a closed palette (`LOOK_COLORS`), never raw CSS: a hand-edited file cannot smuggle a style into
// the grid, and the Excel export writes the same hex the grid shows. Every value is validated when it is READ.

import { CELL_LOOKS_KEY } from "./rowSidecars";

export { CELL_LOOKS_KEY };

/** The palette: name -> hex. One list for the grid, the toolbar swatches and the Excel export. */
export const LOOK_COLORS = {
  red: "#e5484d",
  orange: "#f76b15",
  yellow: "#f5d90a",
  green: "#30a46c",
  teal: "#12a594",
  blue: "#3e63dd",
  purple: "#8e4ec6",
  gray: "#8b8d98",
  black: "#111111",
  white: "#ffffff",
  "light-red": "#fdd8d8",
  "light-orange": "#ffe1c2",
  "light-yellow": "#fff3b0",
  "light-green": "#d3f5dd",
  "light-blue": "#d6e4ff",
  "light-purple": "#ecdcfa",
  "light-gray": "#e3e4e8",
} as const;
export type LookColor = keyof typeof LOOK_COLORS;
export const LOOK_COLOR_NAMES = Object.keys(LOOK_COLORS) as LookColor[];

export type LookAlign = "left" | "center" | "right";
export const LOOK_ALIGNS: readonly LookAlign[] = ["left", "center", "right"];

export interface Look {
  fill?: LookColor;
  color?: LookColor;
  bold?: true;
  italic?: true;
  align?: LookAlign;
}
/** A change to a look: a value sets the field, `null` removes it, an absent field stays. */
export type LookPatch = { [K in keyof Look]?: Look[K] | null };

/** `{ [channel]: { [row | "*"]: look } }` as stored (JSON object keys are strings). */
export type LookMap = Record<string, Record<string, Look>>;

/** The pseudo-channel that holds the row looks, and the record key of a whole-column look. */
export const ROW_LOOKS = "-3";
export const WHOLE = "*";
/** Look records per sheet (the sidecar travels in every save); beyond it the edit is refused with a reason. */
export const MAX_LOOK_RECORDS = 50_000;

const FIELDS = ["fill", "color", "bold", "italic", "align"] as const;
const isColor = (v: unknown): v is LookColor => typeof v === "string" && Object.hasOwn(LOOK_COLORS, v);

/** One look read defensively: only the fields this build understands survive; `undefined` when none does. */
export function sanitizeLook(raw: unknown): Look | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: Look = {};
  if (isColor(r.fill)) out.fill = r.fill;
  if (isColor(r.color)) out.color = r.color;
  if (r.bold === true) out.bold = true;
  if (r.italic === true) out.italic = true;
  if (LOOK_ALIGNS.includes(r.align as LookAlign)) out.align = r.align as LookAlign;
  return Object.keys(out).length ? out : undefined;
}

/** The sidecar read defensively (a hand-edited file may hold anything): well-formed records only. */
/** The alignment of every column that has a whole-column look (`side[col]["*"]`), by channel (-1 = X): what a header
 *  follows so it stands over its own text. Reads only those records, however many cell looks the sheet holds. */
export function columnAligns(metadata: Record<string, unknown> | undefined): Record<number, LookAlign> {
  const raw = metadata?.[CELL_LOOKS_KEY];
  const out: Record<number, LookAlign> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [chan, rows] of Object.entries(raw)) {
    const c = Number(chan);
    if (!Number.isInteger(c) || !rows || typeof rows !== "object" || Array.isArray(rows)) continue;
    const align = sanitizeLook((rows as Record<string, unknown>)[WHOLE])?.align;
    if (align) out[c] = align;
  }
  return out;
}

export function looksOf(metadata: Record<string, unknown> | undefined): LookMap {
  const raw = metadata?.[CELL_LOOKS_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: LookMap = {};
  for (const [chan, rows] of Object.entries(raw)) {
    if (!Number.isInteger(Number(chan)) || !rows || typeof rows !== "object" || Array.isArray(rows)) continue;
    for (const [row, look] of Object.entries(rows)) {
      const clean = sanitizeLook(look);
      if (clean && (row === WHOLE || Number.isInteger(Number(row)))) (out[chan] ??= {})[row] = clean;
    }
  }
  return out;
}

/** How many look records the map holds. */
export const lookCount = (map: LookMap): number => Object.values(map).reduce((n, rows) => n + Object.keys(rows).length, 0);

/** The look a cell shows: its own fields, else its row's, else its column's. `undefined` when it has none. */
export function resolveLook(map: LookMap, row: number, col: number): Look | undefined {
  const own = map[col]?.[row];
  const line = map[ROW_LOOKS]?.[row];
  const column = map[col]?.[WHOLE];
  if (!own && !line && !column) return undefined;
  return { ...column, ...line, ...own };
}

/** What a change applies to: the cells at `cols` x `rows`, whole columns, or whole rows. */
export type LookTarget =
  | { kind: "cells"; cols: readonly number[]; rows: readonly number[] }
  | { kind: "cols"; cols: readonly number[] }
  | { kind: "rows"; rows: readonly number[] };

export interface LooksResult {
  /** The metadata with the change applied (the same object when nothing changed). */
  metadata: Record<string, unknown>;
  /** How many records changed. */
  changed: number;
  refused?: string;
}

/** `patch` merged into `rec`: a value sets, `null` removes. `null` as the whole patch empties the record. */
function merged(rec: Look | undefined, patch: LookPatch | null): Look | undefined {
  if (patch === null) return undefined;
  const out: Record<string, unknown> = { ...rec };
  for (const f of FIELDS) {
    if (patch[f] === undefined) continue;
    if (patch[f] === null) delete out[f];
    else out[f] = patch[f];
  }
  return Object.keys(out).length ? (out as Look) : undefined;
}

const same = (a: Look | undefined, b: Look | undefined): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Apply `patch` (null clears the records of the target) to the looks in `metadata`. The key is removed when the last
 *  record goes, so an emptied sheet is no longer gated (`GATED_METADATA_KEYS`). */
export function withLooks(metadata: Record<string, unknown>, target: LookTarget, patch: LookPatch | null): LooksResult {
  const map = looksOf(metadata);
  let count = lookCount(map);
  let changed = 0;
  let refused: string | undefined;
  const put = (chan: string, key: string, next: Look | undefined) => {
    const was = map[chan]?.[key];
    if (same(was, next)) return;
    if (!was && next && count >= MAX_LOOK_RECORDS) {
      refused ??= `a worksheet holds at most ${MAX_LOOK_RECORDS.toLocaleString()} cell looks: colour whole rows or columns instead`;
      return;
    }
    if (next) (map[chan] ??= {})[key] = next;
    else {
      delete map[chan][key];
      if (!Object.keys(map[chan]).length) delete map[chan];
    }
    count += (next ? 1 : 0) - (was ? 1 : 0);
    changed += 1;
  };
  /** The cell records the explicit act overrides: `patch`'s fields leave them (all of them when clearing). */
  const strip = (chan: string, key: string) => {
    const rec = map[chan]?.[key];
    if (!rec) return;
    put(chan, key, patch === null ? undefined : merged(rec, Object.fromEntries(FIELDS.filter((f) => patch[f] !== undefined).map((f) => [f, null]))));
  };
  if (target.kind === "cells") {
    for (const col of target.cols) for (const row of target.rows) put(String(col), String(row), merged(map[col]?.[row], patch));
  } else if (target.kind === "cols") {
    for (const col of target.cols) {
      const chan = String(col);
      for (const key of Object.keys(map[chan] ?? {})) if (key !== WHOLE) strip(chan, key);
      put(chan, WHOLE, merged(map[chan]?.[WHOLE], patch));
    }
  } else {
    for (const row of target.rows) {
      const key = String(row);
      for (const chan of Object.keys(map)) if (chan !== ROW_LOOKS) strip(chan, key);
      put(ROW_LOOKS, key, merged(map[ROW_LOOKS]?.[key], patch));
    }
  }
  if (changed === 0) return { metadata, changed, refused };
  const next = { ...metadata };
  if (count > 0) next[CELL_LOOKS_KEY] = map;
  else delete next[CELL_LOOKS_KEY];
  return { metadata: next, changed, refused };
}

/** Set (or, with `null`, remove) the look RECORD of single cells, exactly: the paste of copied cells and the clearing of
 *  cut ones. One read of the sidecar however many cells; the cap is `withLooks`'s. */
export function withCellLooks(metadata: Record<string, unknown>, cells: readonly { row: number; col: number; look: Look | null }[]): LooksResult {
  const map = looksOf(metadata);
  let count = lookCount(map);
  let changed = 0;
  let refused: string | undefined;
  for (const { row, col, look } of cells) {
    const chan = String(col);
    const was = map[chan]?.[row];
    if (same(was, look ?? undefined)) continue;
    if (look && !was && count >= MAX_LOOK_RECORDS) {
      refused ??= `a worksheet holds at most ${MAX_LOOK_RECORDS.toLocaleString()} cell looks`;
      continue;
    }
    if (look) (map[chan] ??= {})[row] = look;
    else {
      delete map[chan][row];
      if (!Object.keys(map[chan]).length) delete map[chan];
    }
    count += (look ? 1 : 0) - (was ? 1 : 0);
    changed += 1;
  }
  if (changed === 0) return { metadata, changed, refused };
  const next = { ...metadata };
  if (count > 0) next[CELL_LOOKS_KEY] = map;
  else delete next[CELL_LOOKS_KEY];
  return { metadata: next, changed, refused };
}

/** The look the next click toggles from: true when EVERY target cell is already bold (italic), so a mixed selection
 *  turns it on first. */
export function allHave(map: LookMap, cells: readonly { row: number; col: number }[], field: "bold" | "italic"): boolean {
  return cells.length > 0 && cells.every((c) => resolveLook(map, c.row, c.col)?.[field] === true);
}

/** Readable ink on a fill: dark text on a light fill, light text on a dark one (WCAG relative luminance, 0.5 split). */
export function inkFor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? LOOK_COLORS.black : LOOK_COLORS.white;
}

/** The colours a look draws with: the font colour, else readable ink on the fill, else none (the theme's own). */
export function lookColors(look: Look): { background?: string; color?: string } {
  const background = look.fill && LOOK_COLORS[look.fill];
  const color = look.color ? LOOK_COLORS[look.color] : background ? inkFor(background) : undefined;
  return { ...(background ? { background } : {}), ...(color ? { color } : {}) };
}

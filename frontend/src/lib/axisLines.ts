// The axis popup's "Line & ticks" fields (plan item 54: P12, P13, P14, P15, P91) -- the rule both the canvas
// (`axisLinesDraw.ts`) and the export (`calc/axis_lines.py`) read, pinned by `tests/fixtures/wire/axis_lines.json`.
// Stored on the axis' format as `AxisFormat.lines`; every field is optional and an absent one leaves the axis as it
// was, so a plot nobody touched and an old saved file draw the same pixels.
//
//   line      the axis line: show / hide, width (pt), colour. A width or colour with no `show` shows the line
//             (the canvas draws none by default, so a styled line is never invisible).
//   major     major ticks: direction in / out / both / none, length and width in pt. `both` is symmetric (half
//             inward, half outward). Unset direction = `AxisFormat.ticks` (the older field), else out.
//   minor     the same for minor ticks (they exist on a linear axis with a minor tick count); unset
//             direction = the major one.
//   opposite  the other side (top of X, right of Y): line, ticks and labels each on their own. The line takes the axis'
//             line style and the ticks its tick look. Not where that side is taken: the top axis of an X axis, the
//             Y2 axis beside a Y axis, and Y2 itself.
//
//   labels    tick labels (P21-P23): shown or not, colour, font family and bold, drawn by `axisLabelsDraw.ts` when asked for.
//   special   typed ticks (`custom.at`) with a colour, a length and a grid line of their own (P30), found by position.
//
// FORWARD COMPATIBILITY: `AxisFormat.lines` and the new `AxisGrid` keys are SAFE-DROP against v0.46.0
// (`git show v0.46.0:frontend/src/lib/axisFormat.ts`: sanitizeAxisExtras copies known keys only), so an older release
// draws the axis with its plain line and ticks and the one-colour grid; never a wrong value. Classified in
// `workspaceForwardCompat.ts` (AXIS_FORMAT.lines: safe-drop), not gated.
//
// The sanitizer is here, in a lazy module, not in the eager `sanitizeAxisExtras` (bundle budget): the store may hold a
// file's raw value, every reader (the canvas, the dialog) goes through `cleanLines`, and the export route cleans the
// same way (`calc.axis_lines.clean_lines`).

export type TickDir = "in" | "out" | "both" | "none";

export interface TickLook {
  dir?: TickDir;
  /** pt */
  length?: number;
  /** pt */
  width?: number;
}

/** A grid line's dash (the first two predate the shared dash list; `lib/axisFormat.ts` `GridDash`). */
export type SpecialDash = "solid" | "dash" | "dot" | "dashdot" | "dashdotdot" | "shortdash" | "shortdot" | "shortdashdot";
const SPECIAL_DASHES: readonly string[] = ["solid", "dash", "dot", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"];

/** One typed tick (`AxisFormat.custom.at`) with a look of its own, found by its position: colour of its tick and label,
 *  tick length (pt), and a grid line of its own (drawn although the axis has no grid). */
export interface SpecialTick {
  at: number;
  color?: string;
  length?: number;
  grid?: { color?: string; width?: number; dash?: SpecialDash };
}

export interface AxisLines {
  line?: { show?: boolean; width?: number; color?: string };
  major?: TickLook;
  minor?: TickLook;
  opposite?: { line?: boolean; ticks?: boolean; labels?: boolean };
  /** Tick labels (P21-P23): shown or not, colour, font family (the export's list) and bold; the size is `AxisFormat.size`,
   *  the angle `AxisFormat.rotate`, the text `custom.labels` / prefix / suffix. */
  labels?: { show?: boolean; color?: string; family?: string; bold?: boolean };
  /** Special ticks (P30), at most `MAX_SPECIAL`. */
  special?: SpecialTick[];
}

export const TICK_DIRS: readonly TickDir[] = ["in", "out", "both", "none"];
export const MAX_LINE_PT = 8;
export const MAX_TICK_PT = 24;
export const MAX_TICK_WIDTH_PT = 6;
export const MAX_SPECIAL = 50;
const HEX = /^#[0-9a-f]{6}$/i;
const FAMILY = /^[\w .,()+-]{1,64}$/u;

const inRange = (v: unknown, lo: number, hi: number, openLo = false): v is number =>
  typeof v === "number" && Number.isFinite(v) && v <= hi && (openLo ? v > lo : v >= lo);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function cleanTick(raw: unknown): TickLook | undefined {
  if (!isObj(raw)) return undefined;
  const out: TickLook = {};
  if (TICK_DIRS.includes(raw.dir as TickDir)) out.dir = raw.dir as TickDir;
  if (inRange(raw.length, 0, MAX_TICK_PT)) out.length = raw.length;
  if (inRange(raw.width, 0, MAX_TICK_WIDTH_PT, true)) out.width = raw.width;
  return Object.keys(out).length ? out : undefined;
}

/** `raw` as valid lines, or undefined when nothing valid is left. Invalid pieces are dropped, never repaired. */
export function cleanLines(raw: unknown): AxisLines | undefined {
  if (!isObj(raw)) return undefined;
  const out: AxisLines = {};
  const l = raw.line;
  if (isObj(l)) {
    const line: NonNullable<AxisLines["line"]> = {};
    if (typeof l.show === "boolean") line.show = l.show;
    if (inRange(l.width, 0, MAX_LINE_PT, true)) line.width = l.width;
    if (typeof l.color === "string" && HEX.test(l.color)) line.color = l.color.toLowerCase();
    if (Object.keys(line).length) out.line = line;
  }
  const major = cleanTick(raw.major);
  const minor = cleanTick(raw.minor);
  if (major) out.major = major;
  if (minor) out.minor = minor;
  const o = raw.opposite;
  if (isObj(o)) {
    const opp: NonNullable<AxisLines["opposite"]> = {};
    for (const k of ["line", "ticks", "labels"] as const) if (typeof o[k] === "boolean") opp[k] = o[k];
    if (Object.keys(opp).length) out.opposite = opp;
  }
  const lab = raw.labels;
  if (isObj(lab)) {
    const labels: NonNullable<AxisLines["labels"]> = {};
    if (typeof lab.show === "boolean") labels.show = lab.show;
    if (typeof lab.color === "string" && HEX.test(lab.color)) labels.color = lab.color.toLowerCase();
    if (typeof lab.family === "string" && FAMILY.test(lab.family)) labels.family = lab.family;
    if (typeof lab.bold === "boolean") labels.bold = lab.bold;
    if (Object.keys(labels).length) out.labels = labels;
  }
  const special = cleanSpecial(raw.special);
  if (special) out.special = special;
  return Object.keys(out).length ? out : undefined;
}

function cleanSpecial(raw: unknown): SpecialTick[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<number>();
  const out: SpecialTick[] = [];
  for (const r of raw.slice(0, MAX_SPECIAL)) {
    if (!isObj(r) || typeof r.at !== "number" || !Number.isFinite(r.at) || seen.has(r.at)) continue;
    const t: SpecialTick = { at: r.at };
    if (typeof r.color === "string" && HEX.test(r.color)) t.color = r.color.toLowerCase();
    if (inRange(r.length, 0, MAX_TICK_PT)) t.length = r.length;
    const g = r.grid;
    if (isObj(g)) {
      const grid: NonNullable<SpecialTick["grid"]> = {};
      if (typeof g.color === "string" && HEX.test(g.color)) grid.color = g.color.toLowerCase();
      if (inRange(g.width, 0, MAX_LINE_PT, true)) grid.width = g.width;
      if (typeof g.dash === "string" && SPECIAL_DASHES.includes(g.dash)) grid.dash = g.dash as SpecialDash;
      t.grid = grid; // an empty grid object = a grid line with the default look
    }
    if (Object.keys(t).length > 1) {
      seen.add(r.at);
      out.push(t);
    }
  }
  return out.length ? out : undefined;
}

/** Whether the axis line is drawn: its own `show`, else true when a width or colour is set, else undefined (default). */
export function lineShown(line: AxisLines["line"]): boolean | undefined {
  if (!line) return undefined;
  if (typeof line.show === "boolean") return line.show;
  return line.width !== undefined || line.color !== undefined ? true : undefined;
}

/** Without the opposite-side fields: where that side is taken by another axis. */
export function withoutOpposite(lines: AxisLines | undefined): AxisLines | undefined {
  if (!lines?.opposite) return lines;
  const { opposite: _o, ...rest } = lines;
  void _o;
  return Object.keys(rest).length ? rest : undefined;
}

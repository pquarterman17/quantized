// The dash patterns of a line, in ONE module: Origin's kinds (solid, dash, dot, dash dot, dash dot dot, short
// dash, short dot, short dash dot) and a custom list of lengths. The canvas stroke of a curve, the legend swatch,
// the export (its Python twin `calc/figure_dash.py`) and, next, the shapes and reference lines read these
// numbers; `tests/fixtures/wire/dash_list.json` (written by `dashListFixture.test.ts`) pins both sides to them.
//
// Lengths are in POINTS: an on-screen length is CSS px, which this app reads as pt everywhere (line widths, marker
// sizes), so the same list draws the same on screen and in the PDF. One exception, kept so that no existing figure
// changes: "dashed" and "dotted" are the two kinds that existed before this module; the export still draws them
// with matplotlib's own `--` and `:` (lengths scaled by the line width), and only the five new kinds and a custom
// list are absolute points in the export. The five newer kinds take Origin's own lengths, which GROW with the line width
// (`originDashList`), so `dashPattern` / `dashOf` / `dashSvg` and the export's `dash_linestyle` read the width of the line.
//
// FORWARD COMPATIBILITY (the five newer kinds, `custom` and `SeriesStyle.dash` / `ExportSeriesStyle.dash`): SAFE-DROP, by
// hand against `git show v0.46.0:frontend/src/lib/seriesStyleCycle.ts` and `publicationStyles.ts`: v0.46.0 looks a kind up
// in a three-entry table, so a newer kind draws SOLID, and its publication sanitizer drops `line` values it does not know.
// The curve reopens with the same points and a plain line; never a wrong value. Not gated.
// The marker `dash: "origin"` on a `dashed` / `dotted` line (an imported Origin curve, F-710) is SAFE-DROP the same way:
// v0.46.0 reads no `dash` key (its publication sanitizer's list of kept keys lacks it, `exportStyles` never writes it,
// `calc/figure.py` maps `line` through its three-entry table), so it draws its OWN dashed / dotted, as it drew the
// imported curve before. The five newer kinds are different: v0.46.0 draws them SOLID, where the importer used to
// call them dashed or dotted.
//
// A list alternates on and off lengths. An odd list repeats itself (the canvas rule), so 3 2 1 means 3 2 1 3 2 1.

export type { DashKind } from "./dashListUi";

// "dashed" and "dotted" predate the list: fixed lengths (points) that the export still draws with matplotlib's own.
// `solid` has none, `custom` is the style's own list. The names, the limits' wording and the text parser of the
// Dash control are `dashListUi.ts` (lazy).
const PATTERN: Record<string, string> = { dashed: "8 4", dotted: "2 4" };

// Origin's OWN lengths (docs/origin_re/specimens_w52.md section 5, measured on exports of an Origin line at 1, 2 and 4 pt):
// on / off pairs along the line, one set per width, separated by "|". They grow with the width (1.9 to 2.0 times from
// 2 pt to 4 pt) and are floored on thin lines (below 1 pt the 1 pt set holds). A kind not in `PATTERN` draws these.
const ORIGIN: Record<string, string> = {
  dashed: "5.6 4.6|11.2 10.3|21.7 19.9",
  dotted: "2 4.1|3.5 9.4|6.8 18",
  dashdot: "6.6 2 2 2.1|13.2 5.2 3.5 5.2|25.7 10 6.8 10",
  dashdotdot: "5.2 2 2 2 2 2|10.1 5.2 3.5 5.2 3.5 5.2|19.7 10 6.8 10 6.8 10",
  shortdash: "3 1.7|5.5 4.2|10.8 8",
  shortdot: "1.6 0.7|2.2 2.2|4.1 4.1",
  shortdashdot: "4.4 1.2 1.6 1.1|8.5 3.1 2.2 3.2|16.7 6 4.1 6.1",
};

/** Origin's lengths (points) of `kind` on a line `width` pt wide: the nearest measured widths blended, proportional above 4 pt. */
export function originDashList(kind: string, width: number): number[] | undefined {
  if (!Object.hasOwn(ORIGIN, kind)) return undefined;
  const [a, b, c] = ORIGIN[kind].split("|").map((r) => r.split(" ").map(Number));
  const mix = (p: number[], q: number[], t: number) => p.map((v, i) => v + (q[i] - v) * t);
  const w = Number.isFinite(width) ? width : 1.5;
  const out = w <= 1 ? a : w >= 4 ? c.map((v) => (v * w) / 4) : w <= 2 ? mix(a, b, w - 1) : mix(b, c, (w - 2) / 2);
  return out.map((v) => Math.round(v * 100) / 100);
}

/** The marker on a `dashed` / `dotted` line: Origin's lengths of that kind at the line's width (`SeriesStyle.dash`). */
export const ORIGIN_DASH = "origin";

/** Is `dash` a value `line` can carry: a valid list for `custom`, the marker for `dashed` / `dotted`, nothing else. */
export const validDash = (line: unknown, dash: unknown): boolean =>
  line === "custom" ? validDashList(dash) : dash === ORIGIN_DASH && (line === "dashed" || line === "dotted");

/** A custom list worth storing: 1 to 8 finite lengths (`MAX_DASH_ENTRIES`), each above 0 and at most 50 points (`MAX_DASH_PT`). */
export const validDashList = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length >= 1 && v.length <= 8 && v.every((n) => typeof n === "number" && n > 0 && n <= 50);

/** `list` as an even list of on / off pairs (an odd list is repeated once). */
export const evenDash = (list: readonly number[]): number[] => (list.length % 2 ? [...list, ...list] : [...list]);

/** The dash lengths (points) of `kind` on a line `width` pt wide (the width matters to the five newer kinds only), or
 *  undefined for a solid line, an unknown kind or an invalid custom list. */
export function dashPattern(kind: string | undefined, custom?: unknown, width = 1.5): number[] | undefined {
  if (kind === "custom") return validDashList(custom) ? evenDash(custom) : undefined;
  if (kind && Object.hasOwn(PATTERN, kind)) return custom === ORIGIN_DASH ? originDashList(kind, width) : PATTERN[kind].split(" ").map(Number);
  return kind ? originDashList(kind, width) : undefined;
}

/** An SVG `stroke-dasharray` for a legend swatch drawn at `scale` of the plot's points (undefined = solid). */
export function dashSvg(kind: string | undefined, custom?: unknown, scale = 0.75, width?: number): string | undefined {
  return dashPattern(kind, custom, width)?.map((d) => Math.round(d * scale * 100) / 100).join(" ");
}

/** The canvas dash array of a style: its kind's pattern, or its custom list (undefined = solid). */
export const dashOf = (style: { line?: string; dash?: unknown } | undefined, width?: number): number[] | undefined =>
  style?.line ? dashPattern(style.line, style.dash, width) : undefined;

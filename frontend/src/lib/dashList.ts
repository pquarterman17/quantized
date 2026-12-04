// The dash patterns of a line, in ONE module: Origin's kinds (solid, dash, dot, dash dot, dash dot dot, short
// dash, short dot, short dash dot) and a custom list of lengths. The canvas stroke of a curve, the legend swatch,
// the export (its Python twin `calc/figure_dash.py`) and, next, the shapes and reference lines read these
// numbers; `tests/fixtures/wire/dash_list.json` (written by `dashListFixture.test.ts`) pins both sides to them.
//
// Lengths are in POINTS: an on-screen length is CSS px, which this app reads as pt everywhere (line widths, marker
// sizes), so the same list draws the same on screen and in the PDF. One exception, kept so that no existing figure
// changes: "dashed" and "dotted" are the two kinds that existed before this module; the export still draws them
// with matplotlib's own `--` and `:` (lengths scaled by the line width), and only the five new kinds and a custom
// list are absolute points in the export.
//
// FORWARD COMPATIBILITY (the five newer kinds, `custom` and `SeriesStyle.dash` / `ExportSeriesStyle.dash`): SAFE-DROP, by
// hand against `git show v0.46.0:frontend/src/lib/seriesStyleCycle.ts` and `publicationStyles.ts`: v0.46.0 looks a kind up
// in a three-entry table, so a newer kind draws SOLID, and its publication sanitizer drops `line` values it does not know.
// The curve reopens with the same points and a plain line; never a wrong value. Not gated.
//
// A list alternates on and off lengths. An odd list repeats itself (the canvas rule), so 3 2 1 means 3 2 1 3 2 1.

/** Every value of `SeriesStyle.line`. */
export const DASH_KINDS = ["solid", "dashed", "dotted", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot", "custom"] as const;
export type DashKind = (typeof DASH_KINDS)[number];

/** The kinds that existed before the list: the export draws them with matplotlib's own pattern. */
export const LEGACY_DASH_KINDS: readonly DashKind[] = ["solid", "dashed", "dotted"];

/** Most entries a custom list may have, and the longest single length (pt). */
export const MAX_DASH_ENTRIES = 8;
export const MAX_DASH_PT = 50;

/** The pattern of each kind, points; `solid` has none, `custom` is the style's own list. */
export const DASH_PATTERN: Record<Exclude<DashKind, "solid" | "custom">, readonly number[]> = {
  dashed: [8, 4],
  dotted: [2, 4],
  dashdot: [8, 4, 2, 4],
  dashdotdot: [8, 4, 2, 4, 2, 4],
  shortdash: [4, 2],
  shortdot: [1, 2],
  shortdashdot: [4, 2, 1, 2],
};

export const DASH_NAMES: Record<DashKind, string> = {
  solid: "Solid", dashed: "Dash", dotted: "Dot", dashdot: "Dash dot", dashdotdot: "Dash dot dot",
  shortdash: "Short dash", shortdot: "Short dot", shortdashdot: "Short dash dot", custom: "Custom",
};

/** A custom list worth storing: 1 to `MAX_DASH_ENTRIES` finite lengths, each above 0 and at most `MAX_DASH_PT`. */
export const validDashList = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length >= 1 && v.length <= MAX_DASH_ENTRIES
  && v.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= MAX_DASH_PT);

/** `list` as an even list of on / off pairs (an odd list is repeated once). */
export const evenDash = (list: readonly number[]): number[] => (list.length % 2 ? [...list, ...list] : [...list]);

/** The dash lengths (points) of `kind`, or undefined for a solid line, an unknown kind or an invalid custom list. */
export function dashPattern(kind: string | undefined, custom?: unknown): number[] | undefined {
  if (kind === "custom") return validDashList(custom) ? evenDash(custom) : undefined;
  const p = kind && kind !== "solid" ? (DASH_PATTERN as Record<string, readonly number[] | undefined>)[kind] : undefined;
  return p && [...p];
}

/** An SVG `stroke-dasharray` for a legend swatch drawn at `scale` of the plot's points (undefined = solid). */
export function dashSvg(kind: string | undefined, custom?: unknown, scale = 0.75): string | undefined {
  return dashPattern(kind, custom)?.map((d) => d * scale).join(" ");
}

/** "6 2, 1 2" typed by a user as a list; null if it is not a valid one. */
export function parseDashText(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean).map(Number);
  return validDashList(parts) ? parts : null;
}

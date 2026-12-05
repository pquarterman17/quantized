// Categorical-plot marks (PRIMARY_SOFTWARE_AUDIT_PLAN P2.6 box 1): raw-point
// visibility, jitter, the summary marker and its error bars, and the category
// labels (rotation / wrapping / the two-tier nested axis). Pure — no DOM, no
// store — so the Canvas stage, the export spec and the tests all read ONE
// resolution of the persisted `PlotView.statMarks` (sanitized on load by
// `lib/plotviewSanitize.sanitizeStatMarks`, whose types this re-exports).
//
// THE CONVENTIONS, pinned once and held to the backend by shared fixtures
// (`tests/fixtures/wire/stat_error_bars.json`, `stat_label_wrap.json`, read by
// both `statMarks.test.ts` and `tests/test_calc_figure_stat_marks.py`):
//   * SD   = sample standard deviation, n-1 denominator;
//   * SE   = SD / sqrt(n);
//   * 95% CI = mean -/+ t(0.975, n-1) * SE (two-sided Student t);
//   * every error bar is about the MEAN and needs n >= 2 (none below);
//   * "outliers" = values outside the Tukey 1.5 IQR whiskers (`BoxStat.
//     whislo/whishi`), the rule the box's own fliers use.
// The backend twin is `calc.statplots.error_bar_bounds` +
// `calc.figure_stat_marks` + `calc.figure_category_axis`.
//
// Lazy-only on purpose: the eager bundle carries just the sanitizer.

import type { StatMarks, StatErrorBars, StatPointsMode, StatSummaryMark } from "./plotviewSanitize";
import type { BoxStat, StatMode } from "./statstage";
import { NESTED_LABEL_SEP } from "./statschooser";
import { tCritical95, tCriticalTwoSided } from "./tdist";
import type { ComparisonDisplay, ComparisonMethod } from "./statComparisons";
import { type BoxRule, cleanBoxRule } from "./boxRule";
import { normalizeSig, type SigMarks } from "./sigMarks";
import { normalizeSeriesLooks, type SeriesLooks } from "./statSeriesLooks";
import { normalizeBoxLooks, type BoxLooks } from "./boxLook";
import { cleanSigLook, type SigLook } from "./sigLook";
import { cleanTableRows, type TableRow } from "./axisTableRows";

export type { StatMarks, StatErrorBars, StatPointsMode, StatSummaryMark } from "./plotviewSanitize";

/** Every option resolved for one mode — what the renderer and the export read. */
export interface ResolvedStatMarks {
  points: StatPointsMode;
  /** Jitter half-spread as a fraction of the glyph half-width; 0 = no jitter. */
  jitterWidth: number;
  summary: StatSummaryMark;
  errorBars: StatErrorBars;
  connectMeans: boolean;
  labelRotation: number;
  labelWrap: boolean;
  /** Group brackets under a two-tier axis (present only when chosen). */
  tierBrackets?: true;
  /** The confidence of the CI error bar, percent (present only when not 95). */
  ciLevel?: number;
  /** Bar chart width and gap, percent (present only when not the defaults 80 and 15). */
  barWidth?: number;
  barGap?: number;
  /** The group table rows under the category axis (present only when some are chosen). */
  axisTable?: TableRow[];
  comparisons: ComparisonDisplay;
  compareMethod: ComparisonMethod;
  /** Dunnett's control group label; null = the first group. */
  compareControl: string | null;
  compareExact: boolean;
  /** Significance marks from supplied p-values (`lib/sigMarks`); absent = none (or a malformed saved one). */
  sig?: SigMarks;
  /** The look of each series of a bar chart, by the series' name (`lib/statSeriesLooks`); absent = the palette, as before. */
  seriesLooks?: SeriesLooks;
  /** The look of each box of a box plot, by the level's name (`lib/boxLook`); absent = the box as drawn before. */
  boxLooks?: BoxLooks;
  /** The look of each violin, strip group, or (key `*`) the paired plot, by the level's name (`lib/statModeLook`); absent = as drawn before. */
  modeLooks?: BoxLooks;
  /** A box's quartile and whisker rule (`lib/boxRule`), set only when it differs from the default. */
  boxRule?: BoxRule;
  /** The look of the significance brackets, stars and letters (`lib/sigLook`); absent = as drawn before. */
  sigLook?: SigLook;
  /** Brackets placed by hand, as saved (`lib/sigHand.cleanSigHand` validates where read). */
  sigHand?: unknown;
}

/** Characters per line when category labels wrap (screen and export). With
 *  wrapping off a label is drawn WHOLE on one line on both sides — the screen
 *  cuts it only when the canvas cannot hold a rotated label at all
 *  (`Stage/statRenderAxes.categoryAxisLayout`'s cap). */
export const LABEL_WRAP_WIDTH = 12;
/** Wrapped labels keep at most this many lines (the last one ellipsized). */
export const MAX_WRAP_LINES = 3;

/** The jitter width each mode shows unless the user picks one — the values
 *  the box / strip overlays have always used. */
export function defaultJitterWidth(mode: StatMode): number {
  return mode === "strip" ? 0.85 : 0.7;
}

/** The raw points each mode shows by default: box its outliers (fliers),
 *  strip every point (it has no other glyph), violin none. */
export function defaultPoints(mode: StatMode): StatPointsMode {
  return mode === "strip" ? "all" : mode === "box" ? "outliers" : "none";
}

const sigField = (raw: unknown): { sig?: SigMarks } => {
  const sig = normalizeSig(raw);
  return sig ? { sig } : {};
};

const lookField = (raw: unknown): { seriesLooks?: SeriesLooks } => {
  const seriesLooks = normalizeSeriesLooks(raw);
  return seriesLooks ? { seriesLooks } : {};
};

const boxLookField = (raw: unknown): { boxLooks?: BoxLooks } => {
  const boxLooks = normalizeBoxLooks(raw);
  return boxLooks ? { boxLooks } : {};
};

const modeLookField = (raw: unknown): { modeLooks?: BoxLooks } => {
  const modeLooks = normalizeBoxLooks(raw);
  return modeLooks ? { modeLooks } : {};
};

const boxRuleField = (raw: unknown): { boxRule?: BoxRule } => {
  const boxRule = cleanBoxRule(raw);
  return boxRule ? { boxRule } : {};
};

const sigLookField = (mode: StatMode, raw: unknown): { sigLook?: SigLook } => {
  const sigLook = mode === "box" || mode === "violin" || mode === "strip" || mode === "bar" ? cleanSigLook(raw) : undefined;
  return sigLook ? { sigLook } : {};
};

/** A bar chart's width and gap, percent, only when not the defaults 80 and 15. */
const barFields = (m: StatMarks): { barWidth?: number; barGap?: number } => ({
  ...(m.barWidth !== undefined && m.barWidth !== 80 ? { barWidth: m.barWidth } : {}),
  ...(m.barGap !== undefined && m.barGap !== 15 ? { barGap: m.barGap } : {}),
});

const tableField = (m: StatMarks): { axisTable?: TableRow[] } => {
  const axisTable = cleanTableRows(m.axisTable);
  return axisTable.length ? { axisTable } : {};
};

/** Resolve the persisted (sparse) marks for `mode`. Bar's error bars
 *  default to SE (its long-standing mean +/- SEM); box / strip's to the 95% CI
 *  (the mean marker's long-standing interval). */
export function resolveStatMarks(mode: StatMode, m: StatMarks | null | undefined): ResolvedStatMarks {
  const marks = m ?? {};
  return {
    points: marks.points ?? defaultPoints(mode),
    jitterWidth: marks.jitter === false ? 0 : (marks.jitterWidth ?? defaultJitterWidth(mode)),
    summary: marks.summary ?? "none",
    errorBars: marks.errorBars ?? (mode === "bar" ? "se" : "ci95"),
    connectMeans: marks.connectMeans ?? false,
    labelRotation: marks.labelRotation ?? 0,
    labelWrap: marks.labelWrap ?? false,
    ...(marks.tierBrackets ? { tierBrackets: true as const } : {}),
    ...(marks.ciLevel !== undefined && marks.ciLevel !== 95 ? { ciLevel: marks.ciLevel } : {}),
    ...(mode === "bar" ? barFields(marks) : tableField(marks)),
    comparisons: marks.comparisons ?? "off",
    compareMethod: marks.compareMethod ?? "tukey",
    compareControl: marks.compareControl ?? null,
    compareExact: marks.compareExact ?? false,
    ...sigField(marks.sig),
    ...(mode === "box" ? boxLookField(marks.seriesLooks) : mode === "bar" ? lookField(marks.seriesLooks) : mode === "violin" || mode === "strip" || mode === "paired" ? modeLookField(marks.seriesLooks) : {}),
    ...boxRuleField(marks.boxRule),
    ...sigLookField(mode, marks.sigLook),
    ...(marks.sigHand && (mode === "box" || mode === "violin" || mode === "strip" || mode === "bar") ? { sigHand: marks.sigHand } : {}),
  };
}

/** Error-bar half-width about the mean from (SE, n): `se` itself, `sd` =
 *  SE*sqrt(n), `ci95` = t(0.975, n-1)*SE, `column` = the cell's bound error
 *  column value `err`. NaN = no bar (kind "none", n < 2 or a non-finite SE
 *  for a statistic, no column value for "column"). Bar mode's per-series
 *  stats carry exactly (mean, SE, n, err), so this is the one formula both
 *  its screen and its export use. */
export function errorHalfWidth(kind: StatErrorBars, sem: number, n: number, err?: number, level?: number): number {
  // Figures-audit #8: a one-row cell has no spread to estimate, so the bound
  // error COLUMN's value (a summary table's own SD/SE) is its only meaningful
  // bar. It is its own kind ("from column"), so the error-bar picker names
  // what is drawn: a statistic never silently draws the column instead.
  if (kind === "column") return err !== undefined && Number.isFinite(err) ? err : NaN;
  if (kind === "none" || n < 2 || !Number.isFinite(sem)) return NaN;
  if (kind === "se") return sem;
  if (kind === "sd") return sem * Math.sqrt(n);
  return (level === undefined ? tCritical95(n - 1) : tCriticalTwoSided(n - 1, 1 - level / 100)) * sem;
}

/** A group's error bar `[lo, hi]` about its mean, or null (none to draw).
 *  Reads the box stats' own `sd` / `sem` / `ciLo` / `ciHi` when present (the
 *  backend's numbers), deriving from the SE otherwise. */
export function errorBounds(b: BoxStat, kind: StatErrorBars, level?: number): [number, number] | null {
  if (kind === "none" || b.n < 2 || !Number.isFinite(b.mean)) return null;
  if (kind === "ci95" && level === undefined && Number.isFinite(b.ciLo) && Number.isFinite(b.ciHi)) {
    return [b.ciLo as number, b.ciHi as number];
  }
  const sem = b.sem ?? NaN;
  const half = kind === "sd" && Number.isFinite(b.sd) ? (b.sd as number) : errorHalfWidth(kind, sem, b.n, undefined, level);
  return Number.isFinite(half) ? [b.mean - half, b.mean + half] : null;
}

/** The box / strip / violin request's `error_bars`: those modes never draw
 *  a column (`Stage/statStageMarks.withErrorColumn` already resolves a stored
 *  "column" to the mode's default), so it can only mean "none" there. */
export function categoricalErrorWire(kind: StatErrorBars): Exclude<StatErrorBars, "column"> {
  return kind === "column" ? "none" : kind;
}

const ERROR_BAR_NOTES: Record<Exclude<StatErrorBars, "none" | "column">, string> = {
  sd: "Error bars: SD",
  se: "Error bars: SE of the mean",
  ci95: "Error bars: 95% CI of the mean",
};

/** The footnote naming which error bar a figure draws, or null for "none".
 *  ONE text: the stage shows it under the plot and posts it verbatim as the
 *  export's `error_note` (`calc.figure_group_notes.footnote_text` stacks it
 *  above the caveat), so screen and figure cannot word it differently. ASCII
 *  only, like `groupAxis.balanceCaveat` — matplotlib typesets it. */
export function errorBarNote(kind: StatErrorBars, fromColumn: string | null = null, level?: number): string | null {
  if (kind === "none") return null;
  // Figures-audit #8: bars whose whiskers come from a bound error column say
  // which column, not a statistic the figure never computed. Only the
  // "column" kind draws the column, so only it names one.
  if (kind === "column") return fromColumn ? `Error bars: ${fromColumn} (error column)` : "Error bars: from the error column";
  return kind === "ci95" && level !== undefined ? `Error bars: ${level}% CI of the mean` : ERROR_BAR_NOTES[kind];
}

/** Whether a value is outside the group's Tukey whiskers (a box flier). */
export function isOutlier(v: number, b: Pick<BoxStat, "whislo" | "whishi">): boolean {
  return v < b.whislo || v > b.whishi;
}

/** Greedy word wrap to `width` code points (a longer word hard-split), at
 *  most `maxLines` lines with the last ellipsized. The line-for-line twin of
 *  `calc.figure_category_axis.wrap_label`. */
export function wrapLabel(text: string, width = LABEL_WRAP_WIDTH, maxLines = MAX_WRAP_LINES): string[] {
  const w = Math.max(1, Math.floor(width));
  const lines: string[] = [];
  let cur: string[] = [];
  for (const raw of text.split(" ")) {
    let word = Array.from(raw);
    if (!word.length) continue;
    while (word.length > w) {
      if (cur.length) lines.push(cur.join(""));
      cur = [];
      lines.push(word.slice(0, w).join(""));
      word = word.slice(w);
    }
    if (!word.length) continue;
    if (!cur.length) cur = word;
    else if (cur.length + 1 + word.length <= w) cur = [...cur, " ", ...word];
    else {
      lines.push(cur.join(""));
      cur = word;
    }
  }
  if (cur.length) lines.push(cur.join(""));
  if (!lines.length) return [""];
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const last = Array.from(kept[maxLines - 1]);
    kept[maxLines - 1] = (last.length >= w ? last.slice(0, w - 1).join("") : last.join("")) + "…";
    return kept;
  }
  return lines;
}

export { fitCategoryLabels, type LabelFit } from "./statLabelFit"; // the wrap, smaller, turn rule: `lib/statLabelFit`

/** One maximal run of equal outer levels on a nested axis. */
export interface TierRun {
  label: string;
  first: number;
  last: number;
}

/** A nested axis's [outer, inner] pair, and its split into tiers — `inner`
 *  and `runs` (the consecutive equal outer halves) — or null.
 *
 *  Review finding 4: whether an axis IS nested is a STRUCTURAL fact (a nest
 *  column is active — the caller's `nestLabel`, `null` outside box/violin/
 *  strip with a second factor picked), never something read off the label
 *  TEXT. Sniffing for `NESTED_LABEL_SEP` in the string, as this used to,
 *  misreads a FLAT category value that happens to contain " / " (e.g.
 *  "Co / Pt") as a nested tick. `nestLabel` is the nest column's own display
 *  name, which also fixes the split ITSELF: a genuinely nested label is cut
 *  at ITS marker (`" / {nestLabel} = "`), not the first `NESTED_LABEL_SEP`
 *  in the string — so a NESTED outer level whose own text contains " / "
 *  (e.g. an alloy composition) groups correctly instead of being split
 *  inside its own name. The twin of `calc.figure_category_axis.
 *  nested_tiers`, which takes the pairs straight off the wire's
 *  `axis_style.tiers` rather than re-deriving them. */
export function nestedTiers(
  labels: readonly string[],
  nestLabel: string | null | undefined,
): { pairs: [string, string][]; inner: string[]; runs: TierRun[] } | null {
  if (!nestLabel || !labels.length) return null;
  const marker = `${NESTED_LABEL_SEP}${nestLabel} = `;
  const pairs: [string, string][] = [];
  const inner: string[] = [];
  const runs: TierRun[] = [];
  for (let i = 0; i < labels.length; i++) {
    const cut = labels[i].lastIndexOf(marker);
    if (cut < 0) return null;
    const outer = labels[i].slice(0, cut);
    const inr = labels[i].slice(cut + NESTED_LABEL_SEP.length);
    pairs.push([outer, inr]);
    inner.push(inr);
    const prev = runs[runs.length - 1];
    if (prev && prev.label === outer) prev.last = i;
    else runs.push({ label: outer, first: i, last: i });
  }
  return { pairs, inner, runs };
}

/** An Origin page's merged label cells as the nested axis's pairs: one outer cell per run of equal neighbours
 *  (Origin's table labels), the inner tier blank. The twin of `nestedTiers` for `Dist2Extra.tickLabels`. */
export function cellTiers(cells: readonly string[]): { pairs: [string, string][]; inner: string[]; runs: TierRun[] } {
  const runs: TierRun[] = [];
  cells.forEach((label, i) => {
    const prev = runs[runs.length - 1];
    if (prev && prev.label === label) prev.last = i;
    else runs.push({ label, first: i, last: i });
  });
  return { pairs: cells.map((c): [string, string] => [c, ""]), inner: cells.map(() => ""), runs };
}

/** The export's `axis_style` for these marks, labels and nest column:
 *  `tiered` exactly when `nestLabel` says the axis IS nested (never sniffed
 *  off the label text — see `nestedTiers`), and `tiers` carries the actual
 *  [outer, inner] pairs so the backend never re-splits the composite string
 *  either. With no rotation or wrap chosen, `fit: "auto"` asks the figure
 *  to apply `fitCategoryLabels` in ITS geometry, as the canvas does in its
 *  own. */
export function axisStyleWire(
  r: ResolvedStatMarks,
  labels: readonly string[],
  nestLabel: string | null | undefined,
  cells?: readonly string[] | null,
): { rotation: number; wrap: number | null; tiered: boolean; tiers?: [string, string][]; fit?: "auto"; brackets?: true } {
  const tiers = cells?.length === labels.length ? cellTiers(cells) : nestedTiers(labels, nestLabel);
  const auto = !r.labelWrap && r.labelRotation === 0;
  return {
    rotation: r.labelRotation, wrap: r.labelWrap ? LABEL_WRAP_WIDTH : null, tiered: tiers !== null,
    ...(tiers ? { tiers: tiers.pairs } : {}),
    ...(auto ? { fit: "auto" as const } : {}),
    ...(tiers && r.tierBrackets ? { brackets: true as const } : {}),
  };
}

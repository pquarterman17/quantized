// What Copy Format / Paste Format carries of a statistics plot (plan item 53, P96): the LOOK of each plot type, never what it plots.
// Per plot type (box, violin, strip, bar, paired) the look keys of `statMarks.<mode>`: the points, jitter, summary marker, error-bar kind,
// connected means, label rotation and wrapping, the per-group looks (`seriesLooks`: box, violin, strip, paired and bar looks, keyed by the
// group's name, `*` = every group), the box rule and the look of the significance marks. NOT carried: which comparison test runs (`comparisons`,
// `compareMethod`, `compareControl`, `compareExact`), the supplied p-values (`sig`), an error bar read from a column, and every pick of
// `statPicks` (plot type, columns, grouping, colour by): those are data. A plot with none of those keys captures nothing, and pasting a
// format without them changes nothing, so a plot nobody styled is untouched either way.
//
// Pasting REPLACES the look keys of each plot type the format has (a restyle, as for curves) and leaves every other key of the target's
// marks, and every plot type the format lacks, as they are. Lazy-minded: small, no imports but types and the eager sanitizer.

import { sanitizeStatMarks, type StatMarks, type StatMarksByMode, type StatMarksMode } from "./plotviewSanitize";

export const STAT_LOOK_MODES: readonly StatMarksMode[] = ["box", "violin", "strip", "bar", "paired"];
const LOOK_KEYS = ["points", "jitter", "jitterWidth", "summary", "errorBars", "connectMeans", "labelRotation", "labelWrap", "seriesLooks", "boxRule", "sigLook", "tierBrackets", "ciLevel", "barWidth", "barGap", "axisTable"] as const;

export type StatLookFormat = { [K in StatMarksMode]?: StatMarks };

/** The look keys of one plot type's marks, or null when it has none. */
function lookOf(marks: StatMarks | undefined): StatMarks | null {
  if (!marks) return null;
  const clean = sanitizeStatMarks(marks) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of LOOK_KEYS) if (clean[k] !== undefined && !(k === "errorBars" && clean[k] === "column")) out[k] = structuredClone(clean[k]);
  return Object.keys(out).length ? (out as StatMarks) : null;
}

/** The format's statistics look from a view's marks; undefined when no plot type has one. */
export function captureStatLook(marks: StatMarksByMode | undefined): StatLookFormat | undefined {
  const out: StatLookFormat = {};
  for (const mode of STAT_LOOK_MODES) {
    const look = lookOf(marks?.[mode]);
    if (look) out[mode] = look;
  }
  return Object.keys(out).length ? out : undefined;
}

/** An untrusted (saved) statistics look; undefined when nothing valid is left. */
export function sanitizeStatLook(raw: unknown): StatLookFormat | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const o = raw as Record<string, unknown>;
  const out: StatLookFormat = {};
  for (const mode of STAT_LOOK_MODES) {
    const look = lookOf(o[mode] as StatMarks | undefined);
    if (look) out[mode] = look;
  }
  return Object.keys(out).length ? out : undefined;
}

/** `{ statMarks }` for a paste of `look` over `current`, or {} when the format has none. */
export function statLookPatch(look: unknown, current: { statMarks?: StatMarksByMode }): { statMarks?: StatMarksByMode } {
  const format = sanitizeStatLook(look);
  if (!format) return {};
  const next: StatMarksByMode = { ...current.statMarks };
  for (const mode of STAT_LOOK_MODES) {
    const look = format[mode];
    if (!look) continue;
    const kept: Record<string, unknown> = { ...next[mode] };
    for (const k of LOOK_KEYS) if (!(k === "errorBars" && kept[k] === "column")) delete kept[k]; // error bars read from a column are the target's data
    next[mode] = { ...kept, ...look, ...(kept.errorBars === "column" ? { errorBars: "column" } : {}) } as StatMarks;
  }
  return { statMarks: next };
}

// The auto title of a Y axis that carries several series. The export leg is
// `calc/figure_labels.shared_axis_title`; both read the cases in
// `tests/fixtures/wire/shared_axis_title.json`.
import { displayUnit } from "./unitDisplay";

/** More distinct names than this are listed only while they fit `MAX_LIST_CHARS`. */
const MAX_NAMES = 3;
/** Longest "a, b, c, d" list of four or more names an axis title carries. */
const MAX_LIST_CHARS = 32;

/** One unit group's quantity text. Up to `MAX_NAMES` names, or any count that fits `MAX_LIST_CHARS`: all of them, joined.
 *  Longer lists never truncate (an ellipsis printed in an export reads as a defect and cannot be hovered): the stem the
 *  names share when they have one ("Sample" for "Sample A", "Sample B", ...), else "N channels" (mirrors
 *  figure_labels.quantity_text). */
export function quantityText(shown: readonly string[]): string {
  const list = shown.join(", ");
  if (shown.length <= MAX_NAMES || list.length <= MAX_LIST_CHARS) return list;
  let stem = shown[0];
  for (const n of shown) while (!n.startsWith(stem)) stem = stem.slice(0, -1);
  stem = stem.replace(/[\s_\-:.0-9]+$/, "");
  return stem.length >= 3 ? stem : `${shown.length} channels`;
}

/** A JOINT title over the series' DATA labels and units (origin gap audit 2
 *  #11: a mixed-unit axis used to get no title, a shared unit only "(unit)").
 *  Series are grouped by unit in first-appearance order; each group names its
 *  distinct quantities ("R1, R2 (ohm)"; past three that do not fit, "Sample (emu)" or "7 channels (emu)"), and
 *  groups are joined with " / " ("Resistance (ohm) / Voltage (V)"). Every
 *  series sharing one quantity and unit keeps the plain "Moment (emu)".
 *  Never reads a legend rename. Undefined for no series. `source`: also drop a per-sheet "Book7: " prefix (overlay graphs). */
export function sharedAxisTitle(series: readonly { label: string; unit?: string; axisLabel?: string }[], source = false, maxGroups = Infinity): string | undefined {
  const groups = new Map<string, string[]>();
  for (const s of series) groups.set(s.unit ?? "", [...(groups.get(s.unit ?? "") ?? []), s.axisLabel ?? s.label]);
  const parts = [...groups].map(([unit, all]) => {
    // `source`: a graph drawn from several sheets names its curves "Book7: Magnetic"; when every name in a unit group has
    // such a prefix and no two share one, the prefix is the source, not the quantity (mirrors figure_labels.shared_axis_title).
    const m = all.map((n) => /^(.+?): (.+)$/.exec(n));
    const bare = source && all.length > 1 && m.every(Boolean) && new Set(m.map((x) => x![1])).size === all.length;
    const shown = [...new Set(bare ? m.map((x) => x![2]) : all)].filter(Boolean);
    const quantity = quantityText(shown);
    return unit ? `${quantity} (${displayUnit(unit)})`.trim() : quantity;
  });
  const kept = parts.filter(Boolean);
  // `maxGroups` (an overlay of several sheets): past it the unit groups end in "…" rather than listing every one
  return (kept.length > maxGroups ? [...kept.slice(0, maxGroups), "…"] : kept).join(" / ") || undefined;
}

/** The ONE X title of a graph that overlays sheets with different X columns: `[name, unit]` of each. The same quantity and unit twice
 *  reads once; one shared unit gives one title with it ("Temperature, T" in K), at most two names then "…"; otherwise (units differ)
 *  each "name (unit)" joined with " / ", duplicates dropped, at most two then "…". Fails closed to the longer, true form. */
export function overlayXTitle(pairs: readonly (readonly [string, string])[]): [string, string] {
  const all = [...new Map(pairs.map(([n, u]) => [`${n}\0${u}`, [n, u] as const])).values()];
  const cap = (xs: string[]) => (xs.length > 2 ? [...xs.slice(0, 2), "…"] : xs);
  if (new Set(all.map((p) => p[1])).size > 1) return [cap(all.map(([n, u]) => (u ? `${n} (${u})` : n))).join(" / "), ""];
  return [cap([...new Set(all.map((p) => p[0]))]).join(", "), all[0]?.[1] ?? ""];
}

const SHEET = /^(.+?): (?=.)/;
/** A page that overlays several sheets: its curves' labels carry two or more different "Book7: " prefixes (a single-sheet
 *  graph has none). A LONE curve of such a page drops its own prefix from the auto Y title (calc/figure_labels.overlays_sheets). */
export const overlaysSheets = (series: readonly (AxisSeries & { label: string })[]): boolean =>
  new Set(series.filter((s) => !isCompanion(s)).map((s) => SHEET.exec(s.label)?.[1]).filter(Boolean)).size > 1;
/** `label` without its "Book7: " sheet prefix when `multi` (an overlay page). */
export const stripSheet = (label: string, multi: boolean): string => (multi ? label.replace(SHEET, "") : label);

/** A display series that is not a curve of its own: a companion (the grey
 *  "(excluded)" or accent "(selected)" points, a fit band edge) or an analysis
 *  overlay (fit, baseline, peaks, dy/dx). It never names an axis. */
type AxisSeries = { axis?: number; muted?: boolean; selected?: boolean; band?: number; overlay?: boolean };
const isCompanion = (s: AxisSeries) => !!(s.muted || s.selected || s.band || s.overlay);

/** The series a Y axis' auto title is read from: the CURVES on axis `which`
 *  that are DRAWN (re-audit #13: a hidden error column on the axis blanked
 *  the title, or left only "(unit)"), or every curve on it when none is drawn.
 *  Companions and overlays never count (gap audit 2 #11: a "(selected)"
 *  companion reduced "R1 (ohm)" to "(ohm)"). The export receives only drawn
 *  series, so this is what it titles too. */
export function drawnOnAxis(series: readonly AxisSeries[], hidden: readonly boolean[] | null | undefined, which: number): number[] {
  const onAxis = series.map((_, i) => i).filter((i) => (series[i].axis ?? 0) === which && !isCompanion(series[i]));
  const drawn = onAxis.filter((i) => !hidden?.[i]);
  return drawn.length ? drawn : onAxis;
}

/** Longest plain axis title (characters) the canvas draws. uPlot draws a title
 *  unclipped, so a 5000-character column name ran off the canvas; past this it
 *  ends in "…" (the legend and Library keep the full name). */
export const AXIS_TITLE_MAX = 60;

/** `label` cut to `AXIS_TITLE_MAX` characters with a trailing "…". */
export function clipAxisTitle(label: string | undefined): string | undefined {
  return label?.replace(/^([^]{59})[^]{2,}$/, "$1…");
}

/** An axis title Origin proved HIDDEN (F-330), stored where a title string goes: one space. Unlike "" (the data-derived
 *  auto label) it draws NO title, on screen and in export (the backend takes an explicit label as is). `null` is the same
 *  in a panel's x / y. A reader that does not know it (v0.46.0-rc3) trims it to "" and draws the auto label as before. */
export const BLANK_TITLE = " ";
export const isBlankTitle = (v?: string | null): boolean => v === null || v === BLANK_TITLE;

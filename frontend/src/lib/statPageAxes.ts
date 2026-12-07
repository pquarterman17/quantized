// What an imported statistics page DRAWS on its axes that the view's own fields do not hold: the page's decoded titles
// (`StatPicks.dist2Extra.xTitle` / `yTitle`) and its Y range (`StatPicks.valueRange`) are seeds under the view's fields. The
// Axis popup reads and edits through ONE seeded view (`pageSeededView`), so it shows what is drawn; a field the user types is
// written to the view's own field, which wins over the seed everywhere (`stampAxes` drops the page's window for a typed range,
// `axisCaption` takes the typed title first). Nothing is moved on import and no saved key changes, so a file saved earlier opens
// and draws as it did and release v0.46.0 reads the same keys it always read. Pure.

import type { AxisView } from "./axisDialogModel";
import type { StatPicks } from "./plotviewSanitize";
import { BLANK_TITLE } from "./sharedAxisTitle";

export type PageAxesState = AxisView & { statMode?: boolean; polarMode?: boolean; statPicks?: Pick<StatPicks, "mode" | "valueRange" | "dist2Extra"> };

/** The plot types whose painters fix their value axis to `valueRange` (the box and violin window, the bar chart's range). */
const RANGE_SEEDED: readonly string[] = ["box", "violin", "bar"];

/** Which screen axes a plot type titles from the page's decoded titles: the one rule `statAxisLabels.titledLabels` draws by (a test pins both). */
export function seededTitleAxes(mode: string): readonly ("x" | "y")[] {
  if (mode === "box" || mode === "violin" || mode === "strip" || mode === "bar") return ["x", "y"];
  if (mode === "sideviolin" || mode === "paired") return ["y"];
  if (mode === "histogram" || mode === "ridgeline") return ["x"];
  return [];
}

/** The seeded title of one axis ("" = none): a decoded text, or the hidden mark where the page proves the title hidden. */
function seededTitle(mode: string, extra: StatPicks["dist2Extra"], axis: "x" | "y"): string {
  if (!extra || !seededTitleAxes(mode).includes(axis)) return "";
  const t = axis === "x" ? extra.xTitle : extra.yTitle;
  if (typeof t !== "string") return "";
  return t === "" && mode === "ridgeline" && axis === "x" ? BLANK_TITLE : t; // a ridgeline's proven-hidden x title is ""
}

const has = (s: string | undefined): s is string => typeof s === "string" && s !== "";

/** `s` with the page's seeds laid under its own axis fields, or `s` itself when the window is no imported statistics page (or holds none). */
export function pageSeededView<S extends PageAxesState>(s: S): S {
  if (!s.statMode || s.polarMode || !s.statPicks) return s;
  const mode = s.statPicks.mode ?? "box";
  const out: Partial<AxisView> = {};
  for (const axis of ["x", "y"] as const) {
    const own = axis === "x" ? s.xAxisLabel : s.yAxisLabel;
    const seed = seededTitle(mode, s.statPicks.dist2Extra, axis);
    if (!has(own) && has(seed)) out[axis === "x" ? "xAxisLabel" : "yAxisLabel"] = seed;
  }
  for (const axis of ["x", "y"] as const) {
    const seed = seededRange(s.statPicks, axis);
    if (!seed) continue;
    const own = axis === "x" ? s.xLim : s.yLim;
    const lim: [number | null, number | null] = [own?.[0] ?? seed[0], own?.[1] ?? seed[1]];
    if (lim[0] !== own?.[0] || lim[1] !== own?.[1]) out[axis === "x" ? "xLim" : "yLim"] = lim;
  }
  return Object.keys(out).length ? { ...s, ...out } : s;
}

type Picks = PageAxesState["statPicks"];

/** The range the page draws on `axis` where the view holds none: an imported box / violin / bar page's saved Y range (`valueRange`) and a
 *  ridgeline's value window on X (the stage's own "min" and "max" fields, `dist2Extra.ridgeMin` / `ridgeMax`; either end may be absent). */
export function seededRange(picks: Picks, axis: "x" | "y"): [number | null, number | null] | null {
  if (!picks) return null;
  const mode = picks.mode ?? "box";
  if (axis === "y") {
    const r = picks.valueRange;
    return r && RANGE_SEEDED.includes(mode) && Number.isFinite(r[0]) && Number.isFinite(r[1]) ? [r[0], r[1]] : null;
  }
  const e = picks.dist2Extra;
  if (mode !== "ridgeline" || !e) return null;
  const [lo, hi] = [Number.isFinite(e.ridgeMin) ? (e.ridgeMin as number) : null, Number.isFinite(e.ridgeMax) ? (e.ridgeMax as number) : null];
  return lo === null && hi === null ? null : [lo, hi];
}

/** The imported statistics page seeds a range under `axis` (so a blank field would hand it back and the popup offers Auto). */
export const hasSeededRange = (s: { statMode?: boolean; polarMode?: boolean; statPicks?: StatPicks }, axis: "x" | "y"): boolean =>
  !!s.statMode && !s.polarMode && seededRange(s.statPicks, axis) !== null;

/** The Auto action of the Axis popup on an imported statistics page: `patch` makes `axis` automatic by dropping the range the page seeds under it
 *  (the saved Y range, or the ridgeline's min and max), which a blank field alone would only hand back to the page. Null when the page seeds none. */
export function autoRangePatch(s: { statMode?: boolean; polarMode?: boolean; statPicks?: StatPicks }, axis: "x" | "y"): { statPicks: StatPicks; xLim?: null; yLim?: null } | null {
  if (!hasSeededRange(s, axis)) return null;
  const picks = { ...s.statPicks };
  if (axis === "y") delete picks.valueRange;
  else if (picks.dist2Extra) {
    const { ridgeMin: _lo, ridgeMax: _hi, ...rest } = picks.dist2Extra;
    void _lo; void _hi;
    picks.dist2Extra = rest;
  }
  return { statPicks: picks, ...(axis === "x" ? { xLim: null } : { yLim: null }) };
}

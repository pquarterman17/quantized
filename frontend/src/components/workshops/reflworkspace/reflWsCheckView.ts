// "Do I need this layer?": what the answer is called and drawn as. The sentences are the server's; this only gives a layer its own
// name where the sentence says "layer 2", picks the colour and the word, and builds the rows of the small table.

import type { CheckState, LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { formatFitted, friendlyParam } from "./reflWsResults";

export const STATE_WORD: Record<CheckState, string> = { supported: "Needed", better_without: "Not needed", cannot_tell: "Can't tell" };
export const STATE_MARK: Record<CheckState, string> = { supported: "✓", better_without: "–", cannot_tell: "?" };
/** Three calm colours, from the theme's own tokens; "not needed" is never the colour of an error. */
export const STATE_COLOUR: Record<CheckState, string> = { supported: "var(--ok, var(--accent))", better_without: "var(--text)", cannot_tell: "var(--text-dim)" };

/** The user's name for a layer wherever a sentence says "layer N" (the one place the server's wording is made the user's). */
export const named = (text: string, layerNames: readonly string[]): string => text.replace(/\blayer (\d+)\b/gi, (m, n: string) => layerNames[Number(n)] || m);

const num = (v: number | null | undefined): string => (v === null || v === undefined || !Number.isFinite(v) ? "—" : Math.abs(v) >= 1e5 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(2) : String(Number(v.toPrecision(3))));

export interface CheckRow {
  label: string;
  with: string;
  without: string;
}

/** Two rows are enough: how many values were fitted, and the reduced chi-squared. */
export function checkRows(r: LayerCheckResult): CheckRow[] {
  const find = (re: RegExp) => r.table.find((t) => re.test(t.label));
  const free = find(/^free values$/);
  const red = find(/^reduced/);
  return [
    ...(free ? [{ label: "Fitted values", with: num(free.with), without: num(free.without) }] : []),
    ...(red ? [{ label: "Reduced chi-squared", with: num(red.with), without: num(red.without) }] : []),
  ];
}

/** "Without it, these change": up to three values that moved by more than two of their errors, as "Nickel roughness 5 to 9 Å". */
export function movedValues(r: LayerCheckResult, names: { layerNames: string[]; secondLayerNames: string[] }): string[] {
  return r.changed
    // Layer and domain values only: a background of 1e-14 is not a value of the sample.
    .filter((c) => c.units !== null && Math.abs(c.units) > 2 && /^((S\d|B)\.)?(L\d+\.|mix\.|repeat)/.test(c.name))
    .slice(0, 3)
    .map((c) => {
      const f = friendlyParam(c.name, names);
      // Both are rounded to the error of the fit WITH the part, as the main table rounds a fitted value.
      const err = r.fits.with.parameters.find((q) => q.name === c.name)?.stderr ?? null;
      const a = formatFitted(c.name, c.with, err, false);
      const b = formatFitted(c.now, c.without, err, false);
      return `${f.prefix}${f.label} ${a.valueText} to ${b.valueText}${a.unit ? ` ${a.unit}` : ""}`;
    });
}

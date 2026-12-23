// "Do I need this layer?": what the answer is called and drawn as. The sentences are the server's; this only picks the colour, the
// word and the rows of the two-column table.

import type { CheckState, LayerCheckResult } from "../../../lib/api/reflectivityLayercheck";
import { formatFitted, friendlyParam } from "./reflWsResults";

export const STATE_WORD: Record<CheckState, string> = { supported: "Needed", better_without: "Not needed", cannot_tell: "Cannot tell" };
export const STATE_MARK: Record<CheckState, string> = { supported: "✓", better_without: "–", cannot_tell: "?" };
/** Three calm colours, from the theme's own tokens; "not needed" is never the colour of an error. */
export const STATE_COLOUR: Record<CheckState, string> = { supported: "var(--series-3, var(--accent))", better_without: "var(--series-1, var(--accent))", cannot_tell: "var(--text-dim)" };

const num = (v: number | null): string => (v === null || !Number.isFinite(v) ? "—" : Math.abs(v) >= 1e5 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(2) : String(Number(v.toPrecision(4))));

export interface CheckRow {
  label: string;
  with: string;
  without: string;
}

const CAP = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The rows of the table: chi-squared, free values, reduced chi-squared, then up to three values that moved to make up for the part. */
export function checkRows(r: LayerCheckResult, names: { layerNames: string[]; secondLayerNames: string[] }): CheckRow[] {
  const rows: CheckRow[] = [];
  for (const t of r.table) {
    if (/^(chi-squared|sum of squared)/.test(t.label) || t.label === "free values" || /^reduced/.test(t.label)) rows.push({ label: CAP(t.label), with: num(t.with), without: num(t.without) });
  }
  for (const c of r.changed.slice(0, 3)) {
    const f = friendlyParam(c.name, names);
    const a = formatFitted(c.name, c.with, null, false);
    const b = formatFitted(c.now, c.without, null, false);
    const unit = a.unit ? ` ${a.unit}` : "";
    rows.push({ label: `${f.prefix}${f.label}${unit ? ` (${a.unit})` : ""}`, with: a.valueText, without: b.valueText });
  }
  return rows;
}

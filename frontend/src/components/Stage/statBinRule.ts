// What the marginal's "bins" rule still governs. An axis with an explicit bin width ignores the rule (its edges
// come from the width and start, `calc/statplots_binwidth.py`), so with a width on x the rule applies to y only,
// with one on y to x only, and with both it governs nothing: its select is then disabled (wave 34 U2).

import type { Dist2Extra } from "../../lib/statDist2Extra";

export interface BinRuleScope {
  /** The picker's label: "bins", or which axes still use the rule. */
  label: string;
  /** True when both axes have a width and the rule is unused. */
  disabled: boolean;
  /** Hover text saying why, or undefined while the rule governs both axes. */
  title?: string;
}

export function binRuleScope(extra: Pick<Dist2Extra, "binX" | "binY">): BinRuleScope {
  const x = !!extra.binX;
  const y = !!extra.binY;
  if (x && y) return { label: "bins", disabled: true, title: "Both axes have a bin width, so the rule is not used" };
  if (x) return { label: "bins (y only)", disabled: false, title: "The x axis uses its bin width; the rule applies to y" };
  if (y) return { label: "bins (x only)", disabled: false, title: "The y axis uses its bin width; the rule applies to x" };
  return { label: "bins", disabled: false };
}

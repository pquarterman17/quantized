// Which parts of the Action bar fit (GUI redesign 4.1). Pure. The bar never wraps and never moves its pinned parts:
// when it is too narrow it takes the row's `steps` in order, each one making a single group smaller, until the rest
// fits. A step either swaps a group for its compact form or moves it into the "More" menu.

export interface FitGroup {
  id: string;
  /** Natural width, px. */
  width: number;
  /** Width of the compact form, when the group has one. */
  compact?: number;
}

export interface FitStep {
  id: string;
  to: "compact" | "more";
}

export interface BarFit {
  compact: ReadonlySet<string>;
  more: ReadonlySet<string>;
}

export const EVERYTHING_FITS: BarFit = { compact: new Set(), more: new Set() };

export function fitBar(avail: number, groups: readonly FitGroup[], steps: readonly FitStep[], moreWidth: number): BarFit {
  const compact = new Set<string>();
  const more = new Set<string>();
  const width = () =>
    groups.reduce((sum, g) => sum + (more.has(g.id) ? 0 : compact.has(g.id) ? (g.compact ?? g.width) : g.width), 0) +
    (more.size ? moreWidth : 0);
  for (const step of steps) {
    if (width() <= avail) break;
    if (!groups.some((g) => g.id === step.id)) continue;
    (step.to === "more" ? more : compact).add(step.id);
  }
  return { compact, more };
}

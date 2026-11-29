// One colour per level across a facet grid, for the three item 20 variants that colour by their group: the
// histogram split by a "group by" column, the half violin, and the split violin (`statRenderHist`,
// `statRenderDist3`) and, by the same list, the ridgeline (`computeRidgelineDraw`; the marginal does it inside
// `statDist2Draw`). Without this a panel colours its groups by position in the panel, so a level that is
// absent from a panel (or a panel that starts at another level) shifts the colours of the rest.
//
// The rule is the ridgeline's: a level's colour is its place in the WHOLE plot's level list (`parent`, every
// panel's rows together), carried on the draw as `colorLevels` and sent as the panel's `color_levels` on
// export, which the backend resolves through the client's palette (`figure_stat_colors.position_colors`).
// A split violin colours by SIDE (the "then by" level on the left / right), so its levels are the nest
// levels, not the group labels. The lollipop is one colour for every group, so it has nothing to unify.

import { nestedTiers } from "../../lib/statMarks";
import type { GroupSpec } from "../../lib/statschooser";
import type { StatDrawData } from "./statRender";

/** The plot-wide level names the panels' colours index, in plot order: the group labels, or for a split
 *  violin the distinct "then by" levels. Undefined when the plot has no such list to share. */
export function facetLevelUniverse(
  v: string,
  splitHist: boolean,
  side: string,
  parentGroups: readonly GroupSpec[],
  nestLabel: string | null,
): string[] | undefined {
  if (!((v === "histogram" && splitHist) || v === "sideviolin" || v === "ridgeline") || !parentGroups.length) return undefined;
  const labels = parentGroups.map((g) => g.label);
  if (v === "sideviolin" && side === "split") {
    const tiers = nestedTiers(labels, nestLabel);
    return tiers ? [...new Set(tiers.inner)] : undefined;
  }
  return labels;
}

const levelsOf = (names: readonly string[], universe: readonly string[]): number[] | undefined => {
  const ks = names.map((n) => universe.indexOf(n));
  return ks.length && ks.every((k) => k >= 0) ? ks : undefined;
};

/** `draw` with its panel's colour levels stamped on (the draw itself when it is not a variant this covers, or
 *  a name is not in the plot-wide list). */
export function withFacetLevels(draw: StatDrawData, groups: readonly GroupSpec[], universe: readonly string[]): StatDrawData {
  if (draw.mode !== "histogram" && draw.mode !== "sideviolin") return draw;
  const names = draw.mode === "sideviolin" && draw.style === "split" ? draw.levels : groups.map((g) => g.label);
  const colorLevels = levelsOf(names, universe);
  return colorLevels ? { ...draw, colorLevels } : draw;
}

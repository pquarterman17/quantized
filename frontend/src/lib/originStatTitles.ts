// An Origin marginal or Pareto page's decoded axis titles as Stat Stage picks (`StatPicks.dist2Extra.xTitle` / `yTitle`).
// The importer reads them (`opju_stat_titles`: a marginal page's plain `%(?X)` / `%(?Y)`; the Pareto's "Count" and its
// proven-hidden X title) and the generic seed (`originStatAxes.statAxisSeed`) already turns them into picks for the kinds it
// owns; these two kinds keep their own seeds, which dropped the titles. A Q-Q page decodes none (its axis titles are no
// template the importer proves) and a CDF page opens on the XY stage, so neither has anything to carry here.
// An empty wire title proves nothing and keeps the stage's own label; a proven-hidden one is blank (F-330). Pure. Lazy.
import type { StatPicks } from "./plotviewSanitize";
import { cleanDist2Extra } from "./statDist2Extra";
import { titleHidden } from "./originHiddenTitles";
import type { OriginFigure } from "./originFigureTypes";
import { BLANK_TITLE } from "./sharedAxisTitle";

type TitleFig = Pick<OriginFigure, "x_title" | "y_title" | "x_title_hidden" | "y_title_hidden">;
type Seed = { statMode?: true; statPicks?: StatPicks };

/** `seed` with the page's axis titles added to its picks' `dist2Extra`; a seed with no picks (a page that did not open) is returned as it was. */
export function withStatTitles(seed: Seed, fig: TitleFig): Seed {
  if (!seed.statPicks) return seed;
  const pick = (axis: "x" | "y") => fig[`${axis}_title`] || (titleHidden(fig, axis) ? BLANK_TITLE : undefined);
  const titles = cleanDist2Extra({ xTitle: pick("x"), yTitle: pick("y") });
  if (!titles || !Object.keys(titles).length) return seed;
  return { ...seed, statPicks: { ...seed.statPicks, dist2Extra: { ...seed.statPicks.dist2Extra, ...titles } } };
}

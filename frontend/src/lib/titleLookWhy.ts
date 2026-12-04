// Where an axis title's look (`lib/titleLook.ts`) is drawn, and the reason where it is not: the Axis popup greys a field out
// WITH the reason, so no control is left on that does nothing. The statistics painters draw a title in the one monospace face
// at one fixed spot (bold, italic and size they take); the polar plot draws none of the plot's axis titles; the panels of a
// small-multiples grid and a stack are laid out by their own stage, which draws plain titles.

import type { PlotView } from "./plotview";

type Where = Pick<PlotView, "statMode" | "polarMode" | "stackMode"> & { facetKey: unknown };

/** Why the title's font, colour, angle and "Show title" do not apply here (null = they do). */
export function titleLookWhy(s: Where): string | null {
  if (s.statMode && s.polarMode) return "not on a polar plot.";
  if (s.statMode) return "a statistics plot draws its axis titles in its own font and place.";
  if (s.facetKey !== null && s.facetKey !== undefined) return "not on small-multiples panels yet.";
  if (s.stackMode) return "not on stacked panels yet.";
  return null;
}

/** Why bold and italic do not apply (the statistics plots take both). */
export function titleStyleWhy(s: Where): string | null {
  return s.statMode && !s.polarMode ? null : titleLookWhy(s);
}

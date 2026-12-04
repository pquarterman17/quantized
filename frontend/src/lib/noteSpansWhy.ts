// Where a note's colour / size / font / underline runs are drawn, and why not: a statistics plot draws its notes through its own
// painter (`Stage/statRender`), which has no runs; every other plot draws them with the annotation plugin and the export.

import type { PlotView } from "./plotview";

/** Why the span toolbar of a note's text is greyed out (null = the plot draws the runs). */
export const noteSpansWhy = (s: Pick<PlotView, "statMode">): string | null =>
  s.statMode ? "a statistics plot draws its notes in its own font." : null;

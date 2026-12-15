// The "summary" control of a box page whose mean is a LOOK mark. An Origin box page draws its mean through the box look
// (`statMarks.box.seriesLooks[*].mean.on`) and leaves the stage's own summary marker "none" (the two would draw a mean twice), so the
// plain control read "none" over a plot with a mean on it. The control reads the mean the plot draws and writes through to the look:
// choosing "none" or another summary switches the look's mean off, choosing "mean" switches it back on (never adding a second marker).

import type { BoxLook, BoxLooks } from "./boxLook";
import type { StatSummaryMark } from "./statMarks";

const holdsMean = (l: BoxLook | undefined): l is BoxLook & { mean: NonNullable<BoxLook["mean"]> } => !!l?.mean;

/** Whether some look of the box plot draws a mean (a group's own look or the "all groups" look). */
export const lookMeanOn = (looks: BoxLooks | undefined): boolean => !!looks && Object.values(looks).some((l) => l?.mean?.on === true);

/** Whether the looks define a mean symbol at all (on or off): the importer's, or the user's. */
export const lookHasMean = (looks: BoxLooks | undefined): boolean => !!looks && Object.values(looks).some(holdsMean);

/** The summary the plot shows: the stage's own marker, else "mean" while a look draws one. */
export const shownSummary = (summary: StatSummaryMark, looks: BoxLooks | undefined): StatSummaryMark =>
  summary === "none" && lookMeanOn(looks) ? "mean" : summary;

const withMean = (looks: BoxLooks, on: boolean): BoxLooks =>
  Object.fromEntries(Object.entries(looks).map(([k, l]) => [k, holdsMean(l) ? { ...l, mean: { ...l.mean, on } } : l]));

/** The patch for choosing `next` in the summary control: the stage's marker, and the looks' mean on exactly when "mean" is chosen over a look that has one. */
export function summaryPatch(next: StatSummaryMark, looks: BoxLooks | undefined): { summary: StatSummaryMark; looks?: BoxLooks } {
  if (!lookHasMean(looks)) return { summary: next };
  if (next === "mean") return { summary: "none", looks: withMean(looks!, true) }; // the look draws it: a second marker would double it
  return { summary: next, ...(lookMeanOn(looks) ? { looks: withMean(looks!, false) } : {}) };
}

// The series styles a spatial page's OWN panels carry. The lazy plot parts (the marks chunk a dashed Origin curve waits for,
// `marksLoader.usesMarks`) are asked for from the styles the stage lists; the window's styles say nothing about a page's panels,
// so a page applied before any other graph kept its dashed curves hidden for good (they sat in the legend only).
import type { SpatialPanel } from "../../lib/multipanel";
import type { SeriesStyle } from "../../lib/types";

export const panelSeriesStyles = (panels: readonly SpatialPanel[]): SeriesStyle[] => panels.flatMap((p) => Object.values(p.seriesStyles ?? {}));

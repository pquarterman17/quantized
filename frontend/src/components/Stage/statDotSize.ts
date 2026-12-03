// The Statistics stage's dot sizes, in px. The export draws the same dot RELATIVE TO THE PLOT (`calc/figure_stat_dots.py`: the
// diameter over a reference plot width of 700 px), pinned by `tests/fixtures/wire/stat_dot_size.json` and `statDotSize.test.ts`.

/** A box's outlier (flier) dot radius. */
export const FLIER_RADIUS = 2.5;
/** A raw jittered point's radius (box, strip, violin). */
export const POINT_RADIUS = 2;

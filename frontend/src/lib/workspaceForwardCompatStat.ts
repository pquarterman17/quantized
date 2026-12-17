// The Stat Stage classifications for workspaceForwardCompat.ts: the marks and the picks a window saves, and the keys nested in
// `StatPicks.dist2Extra` that were classified by hand. Split out of workspaceForwardCompat.ts for the .ts size ceiling; read that
// file's header for what each class means and how to extend a map. CLASSIFICATIONS there lists both maps, so the test's ratchet
// still sees them.
//
// NESTED KEYS `StatPicks.dist2Extra.xTitle` / `yTitle` and `StatPicks.valueRange` on a box / violin / bar page (an Origin Stat
// page's decoded axis titles and Y range; lib/originStatAxes.ts): SAFE-DROP, classified by hand against
// `git show v0.46.0-rc3:frontend/src/lib/statDist2Extra.ts` and `components/Stage/useStatStage.ts`. rc3's cleanDist2Extra
// reads listed keys only (no `xTitle` / `yTitle`), so it drops both titles and the plot reopens with the stage's generic
// labels; rc3 reads `valueRange` for the bar chart alone, so a box / violin plot reopens on its own autoscale. Only a
// DISPLAY choice is lost, never rows or values. Not gated (a file holding `dist2Extra` is already a v10 file).
//
// NESTED KEYS `StatPicks.dist2Extra.paretoBarColor` / `paretoLineColor` (the Stat Pareto's bar and cumulative-line colours;
// lib/statDist2Extra.ts): SAFE-DROP, same reading of rc3's cleanDist2Extra (listed keys only): an rc3 reader reopens the Pareto in the
// theme colours, same rows and bars.
//
// NESTED KEY `StatPicks.dist2Extra.paretoLineDash` (the Stat Pareto's cumulative-line dash kind, F-930): SAFE-DROP, same reading of rc3's
// cleanDist2Extra (listed keys only): an older reader reopens the same rows, bars and percents with a solid line. Not gated.
//
// NESTED KEYS `StatPicks.dist2Extra.paretoBarValue` / `paretoBarValueColor` (the data labels an Origin Pareto page drew on its bars, F-1470): SAFE-DROP,
// same reading of rc3's cleanDist2Extra (listed keys only): an older reader reopens the same rows and bars without the numbers written on them. Not gated.
//
// NESTED KEYS `StatPicks.dist2Extra.paretoKeepOrder` / `paretoCentreLine` / `paretoRightMax` (the Stat Pareto's opt-in ParetoBin layout: the
// sheet's category order, the cumulative line on the bar centres, the right axis top; lib/statDist2Extra.ts, F-920): SAFE-DROP, same reading of
// rc3's cleanDist2Extra (listed keys only). An older reader reopens the same rows as the plain Pareto: the same bars and the same cumulative
// percents, the bars sorted by size, the line on the bar edges from 0 and the right axis to 100: a different ORDER and line position of
// values it computes itself from the rows, never a changed or lost value. Not gated (a file holding `dist2Extra` is already a v10 file).
//
// NESTED KEYS `StatPicks.dist2Extra.rightCols` / `rightRange` / `rightStep` / `rightTitle` (a box / violin plot's right-hand Y axis: the plotted columns drawn
// against it, its span, tick step and title; lib/statRightAxis.ts, F-967): GATED at v11 (`NEW_SINCE_V046RC3`, value gate `STAT_RIGHT_AXIS` in
// workspaceValueGates.ts), by OWNER DECISION (2026-12-12), after first being classified safe-drop. Measured against rc3's cleanDist2Extra (listed keys
// only): an older reader drops all four and reopens the same rows with every column on the LEFT axis, which keeps the layer's `valueRange`, so the
// right-hand columns draw on a scale that is not theirs (clipped, or autoscaled): a wrong picture, not a plainer one. The owner chose that no older
// release ever shows it: `dist2Extra` alone is v10, which rc3 and the final release read, so a file holding any of the four keys is written as v11, which
// they refuse. A file with none of them keeps its version byte for byte.
//
// NESTED KEYS `ridgeMin` / `ridgeMax` / `ridgeCut` / `ridgeAlpha` / `ridgeOutline` (the ridgeline's
// value-axis limits, density extension, fill opacity and outline): SAFE-DROP, classified by hand against rc3's cleanDist2Extra (none of
// the five is listed): rc3 reopens the same densities over the same rows with the data's own range, a 2-bandwidth extension (the limits
// and the extension only choose where a curve is shown or ends, never its values), 0.7 opacity and no outline. Not gated.
//
// NESTED KEYS `StatPicks.dist2Extra.histFixed` / `histHeight` / `histCum` (the Stat histogram's fixed bins, bar height and cumulative line;
// lib/statHistOpts.ts) and the `StatPicks.fit` VALUES `lognorm` / `expon` / `weibull_min` / `gamma`: SAFE-DROP, classified against
// `git show v0.46.0:frontend/src/lib/statDist2Extra.ts` (cleanDist2Extra reads listed keys only, so the three are dropped) and
// `git show v0.46.0:frontend/src/lib/plotviewSanitize.ts` (STAT_PICK_VALUES lists the four old fits only, so a new one reads as no fit).
// v0.46.0 reopens the same rows as the same histogram on the named bin rule, as a count, with no cumulative line and no curve for a new
// family: a plainer figure with other bin edges, never a wrong value and never a lost neighbour. Not gated (a file holding `dist2Extra`
// is already a v10 file; `fit` is a v0.34 key).
//
// NESTED KEYS `StatPicks.dist2Extra.labelRow` / `labelPrefix` / `groupRow` / `legendLabels` / `legendBind` / `stars` / `starsHidden` / `xBox` / `xBoxHidden` (an Origin box page's tick-label
// RULE, sub-group row, colour-legend entries and bound significance stars; read live, `components/Stage/statLiveText.ts`, `statPageMarks.ts`): SAFE-DROP,
// checked against `git show v0.46.0-rc3:frontend/src/lib/statDist2Extra.ts`: rc3's cleanDist2Extra drops unknown keys, so an older app draws the column
// names in one colour per box with no legend or stars and loses nothing else (the same rows, boxes and values; a plainer figure, never a wrong one). Not gated.
// `xBox` is also written by a USER choice on a plain sheet ("X column 'Ctrl' is not drawn" > "Plot it as a group", components/Stage/statXColumnNote.ts): the same key, the same classification. An older
// release drops it and draws the plot without the X column's group, exactly as before the choice; the same rows, boxes and values for every other column.
// NEW VALUES of `labelRow` (`units`, `row:<n>`, set from the box popup's Labels tab on any dataset): v0.46.0's `cleanDist2Extra` accepts only `comments` / `long_name` and
// drops `labelRow` AND `labelPrefix` for any other value (`git show v0.46.0:frontend/src/lib/statDist2Extra.ts`), so it draws the column names: SAFE-DROP, no new key.
// NESTED KEY `StatPicks.dist2Extra.headerBand` (an Origin page's header band over the frame, `components/Stage/statHeaderBand.ts`, F-1480): SAFE-DROP like the keys above, rc3's
// cleanDist2Extra drops it and draws the frame without the band (a plainer figure over the same rows, boxes and values; the value axis is unchanged). Not gated.
// NESTED KEY `StatPicks.dist2Extra.tickNames` (an Origin page's tick names from a dataset it does not plot, `OriginFigure.tick_names`, F-1321): SAFE-DROP like the keys above, rc3's
// cleanDist2Extra drops it and draws the column names (a plainer figure, never a wrong value). Not gated.

import type { StatMarks, StatPicks } from "./plotviewSanitize";
import type { V034Class } from "./workspaceForwardCompat";

type Classify<T> = Record<keyof T, V034Class>;
const V = "v034" as const;
const G = "gated" as const;
const S = "safe-drop" as const;
export const STAT_MARKS: Classify<StatMarks> = {
  points: V, jitter: V, jitterWidth: V, summary: V, errorBars: V, connectMeans: V, labelRotation: V, labelWrap: V,
  // Significance brackets / letters (gap audit 8 lane SIG): 0.34 and 0.38's
  // sanitizeStatMarks keep only the keys they list, so a saved choice would be dropped.
  comparisons: G, compareMethod: G, compareControl: G, compareExact: G,
  // Supplied-p-value significance marks (item 23): v0.45.0's sanitizeStatMarks keeps only the keys it lists (measured), so it drops `sig`.
  sig: G,
  // A box's quartile / whisker rule: SAFE-DROP, checked against `git show v0.46.0:frontend/src/lib/plotviewSanitize.ts`: its sanitizeStatMarks keeps
  // only the keys it lists, so v0.46.0 drops `boxRule` on open + save and draws the box with linear quartiles and 1.5 x IQR whiskers over the same rows.
  // Only the look of the box is lost, never a value: a plainer box, with no rule note under it. Not gated.
  boxRule: S,
  // The look of each series of a bar chart (wave 50): SAFE-DROP, `git show v0.46.0:frontend/src/lib/plotviewSanitize.ts`: its sanitizeStatMarks keeps listed keys only, so the bars reopen in the palette, same rows and values.
  // The same key on the BOX mode's marks (`statMarks.box.seriesLooks`, plan item 53: style, fill, border, lines, symbols, box width, gap, keyed by level name, `*` = all
  // groups): SAFE-DROP by the same reading (`git show v0.46.0:frontend/src/lib/plotviewSanitize.ts` keeps listed keys only, and a v0.46.0 save writes it back WITHOUT the look).
  // v0.46.0 reopens the same rows as the plain box it always drew; the pitch inside a group is `StatPicks.dist2Extra.groupPitch`, a v0.46.0 key it reads (0.3 to 1) and draws
  // for an Origin page that groups by Comments only: on a nested axis it draws the even layout. Never a wrong value, never a lost neighbour.
  seriesLooks: S,
  // The look of the significance brackets, stars and letters (`statMarks.<mode>.sigLook`, plan item 53): SAFE-DROP by the same reading of v0.46.0's sanitizeStatMarks (listed keys only):
  // v0.46.0 draws the same brackets at the same places in the plain font and 1 pt line. Only the look is lost, never a mark.
  sigLook: S,
  // Significance brackets placed by hand (`statMarks.<mode>.sigHand`, plan item 53, S25): SAFE-DROP by the same reading of v0.46.0's sanitizeStatMarks (listed keys only):
  // v0.46.0 drops the list on open and draws the automatic brackets of the test again (a detached one included, with the test's own text at its own height).
  // Never a wrong statement, never a lost neighbour; only the hand brackets are lost.
  sigHand: S,
  // Group brackets under a two-tier axis (`statMarks.<mode>.tierBrackets`, plan item 53): SAFE-DROP by the same reading of v0.46.0's sanitizeStatMarks
  // (`git show v0.46.0:frontend/src/lib/plotviewSanitize.ts`, listed keys only): v0.46.0 draws the same two tiers with separators between the groups.
  // Only the look of the tier is lost, never a label or a value.
  tierBrackets: S,
  // The confidence of the CI error bar (`statMarks.<mode>.ciLevel`, plan item 53): SAFE-DROP by the same reading of v0.46.0's sanitizeStatMarks (listed keys only):
  // v0.46.0 draws the 95 % interval and its footnote says "95% CI of the mean", the same rows and means. A wider or narrower bar, truthfully labelled; never a lost value.
  ciLevel: S,
  // A bar chart's width and gap (`statMarks.bar.barWidth` / `barGap`, plan item 53, S58): SAFE-DROP by the same reading of v0.46.0's sanitizeStatMarks (listed keys only):
  // v0.46.0 draws the same bars over the same rows at the default width and gap (80 and 15 percent). Only the spacing is lost, never a bar or a value.
  barWidth: S,
  barGap: S,
  // The group table under the category axis (`statMarks.<mode>.axisTable`, plan item 53, S57): SAFE-DROP by the same reading of v0.46.0's sanitizeStatMarks (listed keys only):
  // v0.46.0 draws the same plot with no table under it. Only the numbers printed under the axis are lost, never a box or a value (the table repeats what the plot summarises).
  axisTable: S,
};
// The Stat Stage picks (`PlotView.statPicks`): 0.34's sanitizeStatPicks keeps
// only the keys it lists, so an Origin 100 % stack would reopen as a plain
// stack of raw values, and its saved Y range would be lost.
export const STAT_PICKS: Classify<StatPicks> = {
  mode: V, dist: V, bins: V, fit: V, barStack: V, cols: V, barPercent: G, valueRange: G, histCols: G,
  // CDF plot + rug (plan item 20): a cdf-mode save always carries cdfY, so it is never silently a box plot in 0.34.
  cdfY: G, cdfBand: G, rug: G,
  // Marginal + ridgeline (item 20): each such save always carries its own gated field(s), so 0.34 never reopens it as a box plot.
  // The margin kinds `density` and `violin` (plan item 53, S51) are values of the same gated `marginal` pick; v0.46.0 reads only histogram / box / rug.
  marginal: G, ridgeOverlap: G, ridgeBw: G,
  // Marginal size-by column and the per-ridge scale: v0.45.0's sanitizeStatPicks keeps only the keys it lists, so it drops both.
  ridgeEach: G, marginalSize: G, marginalColor: G, marginalSplit: G,
  // Half / split violin, paired, lollipop and stacked histogram (item 20): each new mode's save carries its own gated pick(s).
  violinSide: G, pairedCi: G, lollipopStat: G, lollipopSort: G, histStack: G,
  // Item 20 variants: v0.45.0's sanitizeStatPicks keeps only the keys it lists (measured), so each is dropped.
  violinMarks: G, pairedDirection: G, lollipopHoriz: G, histSplit: G,
  // Item 20 extras: the same, so a v0.45.0 reader would drop each of these keys too.
  violinMean: G, violinRain: G, pairedTol: G, histPercent: G, lollipopWhisker: G,
  // Lollipop whisker caps and the ridgeline grid on one scale: v0.45.0 keeps only the keys it lists, so both are dropped.
  lollipopCaps: G, ridgeShared: G,
  // Side-by-side histogram layout: v0.50.0's sanitizeStatPicks drops it and the plot would reopen overlaid (a different picture); NEW_SINCE_V050.
  histSide: G,
  // A paired plot of three or more columns: v0.50.0's sanitizeStatPicks drops the key and the plot would reopen as the first two columns only; NEW_SINCE_V050.
  pairedMore: G,
  // Marginal bin width, ridgeline colours / legend / x title (one object): rc2's sanitizeStatPicks keeps only the keys it lists, so it drops it.
  dist2Extra: G,
  // Pareto: v0.46.0-rc2 reads no `pareto` mode (it would reopen as a box plot) and keeps none of these keys; NEW_SINCE_V046.
  paretoSum: G, paretoTable: G,
  pageTitles: S, // SAFE-DROP: an older build drops it and titles the bars by its own generic rule; only a title differs, never a value
};

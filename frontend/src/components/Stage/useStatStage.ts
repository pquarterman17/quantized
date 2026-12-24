// Statistics stage — state hook (the workshop pattern: hook + view, mirrors
// useMapCuts.ts alongside MapStage). Box/Violin group a value column by a
// categorical column (lib/modeling + lib/statschooser, like the Tabulate
// workshop) or fall back to one group per PLOTTED channel when the dataset
// carries no categorical column; Q-Q and Histogram work on one picked column.
// Reads the dataset's ANALYSIS view (lib/rowstate.analysisData, guard #11) so
// exclusion (#50) and the local filter (#53) both hold everywhere. Box has a
// client-side offline fallback (lib/statstage.boxStatsClient — the exact same
// algorithm as calc.statplots.box_stats); Violin/Q-Q/Histogram need the
// backend and surface an error otherwise — Violin specifically degrades to
// Box rather than ever fabricating a KDE offline.
//
// Parameterized over explicit params rather than store reads (MULTI_PLOT_PLAN
// item 15, the usePlotPayload precedent): the focused `StatStage` wrapper
// feeds it the live singleton fields (byte-identical behavior — the params
// are the exact store-selected references it used to read itself), while a
// background window feeds it the window's OWN `PlotView` snapshot
// (`windows/BackgroundAltModes.tsx`). ZERO store value imports (types only).
//
// Faceting (GUI_INTERACTION #11 residual): Box/Violin/Strip/Bar can facet by a
// second categorical column (`facetCol`, a persisted pick — see
// useStatStagePicks.ts). When set, `drawFacets` holds one draw per facet-column
// level (`lib/facet.facetSlices` re-runs the SAME group/bar pipeline per
// slice) and the flat `draw` goes null; `drawFacets` is null the rest of the
// time. Background windows never facet (`BackgroundAltModes` drops a saved
// facet pick: it draws one flat panel).
//
// Faceted export (GUI_INTERACTION #12 slice 4b): `exportFigure` renders a
// small-multiples figure server-side (`calc.figure_facets`, the SAME
// ceil(sqrt(n)) grid drawFacets shows on screen) instead of the flat single
// panel. Box/Violin facets carry each panel's raw finite-value groups
// (`FacetDraw.rawGroups`, attached by `computeFacetGroupDraws`) AND that
// panel's own resolved mode (`FacetDraw.draw.mode`) — a violin facet that
// independently degraded to box on screen exports as box, per-slice mode
// fidelity, not a uniform re-request of the top-level picked mode.

import { useEffect, useMemo, useState } from "react";
import { type BarChartData } from "../../lib/barlayout";
import { facetSlices } from "../../lib/facet";
import { effectiveChannels } from "../../lib/plotdata";
import { levelChannels } from "../../lib/statLevelChannels";
import { useStatRows } from "./useStatRows";
import { useLogMask } from "./useLogMask";
import type { GroupSpec } from "../../lib/statschooser";
import {
  categoricalChannels,
  resolveGroups,
  resolveGroupsIndexed,
  type IndexedGroupSpec,
} from "../../lib/statstage";
import { statColorOf } from "../../lib/statColor";
import { withPickedXGroup } from "../../lib/statPicks";
import { percentBars, withColumnErrors } from "../../lib/barMatrix";
import { needsBarRaw } from "./statBarMarks";
import { useStatBarSeries } from "./useStatBarSeries";
import { figureErrorNote } from "./statErrorNote";
import { applyLevels, levelAxes } from "./statStageLevels";
import { needsPoints, stageMarks, withErrorColumn, withMarks, withNestLabel } from "./statStageMarks";
import { useLegendObjects, withLiveLayout } from "./statBoxSpacing";
import { withXBox } from "./statXColumnBox";
import {
  computeBarData,
  computeBoxDraw,
  computeStripDraw,
  computeViolinDraw,
} from "./useStatStageCompute";
import { computeColumnDraw } from "./statColumnDraw";
import { computeRidgelineDraw } from "./statDist2Draw";
import { computeGroupedDraw } from "./statDist3Draw";
import { isDistGroupMode } from "./statDrawKinds";
import { useBrokenDraw } from "./statBreakStamp";
import { useStampedDraw, useStampedFacets } from "./statDist3Stamp";
import { runFacetCompute } from "./statFacetCompute";
import { facetVariant } from "./statFacetVariants";
import { channelTitleOf, titledLabels, withValueRange } from "./statAxisLabels";
import { useMixedUnitGate } from "./statMixedUnits";
import { histogramColumns } from "./statHistMulti";
import { drawNote } from "./statDrawNote";
import { useAxisStamp, useRightAxisSpec } from "./useStatAxisStamp";
import { useStatComparisons } from "./useStatComparisons";
import { useStatMarksState } from "./useStatMarksState";
import { useStatStageDraws } from "./useStatStageDraws";
import { useStatStageExport } from "./useStatStageExport";
import { useStatStagePicks } from "./useStatStagePicks";
import type { StatColumn, StatStageState, UseStatStageParams } from "./useStatStageTypes";

export type { FacetDraw } from "./useStatStageCompute";
export type { StatColumn, StatStageState, UseStatStageParams } from "./useStatStageTypes";

export { BIN_RULES, DISTRIBUTIONS } from "../../lib/plotviewSanitize";

export function useStatStage(params: UseStatStageParams): StatStageState {
  const { active, yKeys, xKey, seriesOrder, seed, onSeedConsumed } = params;
  const hideEmpty = params.hideEmptyLevels ?? false;
  const showN = params.showGroupN ?? true;

  // ONE `droppedRows` pass for both: `data` (every mode reads it) and
  // `rowIds`, the original dataset row behind each `data` row (null: nothing
  // dropped) — used only by the indexed-groups memo below, when box/strip
  // points are actually drawn. Two separate `analysisData`/`analysisRowIds`
  // calls used to re-derive the same exclusion ∪ filter Set twice per
  // `active` change regardless of mode; this computes it once.
  const { data: rawData, rowIds, window: rowWindow } = useStatRows(active, params.rowRange); // + the plot's row window

  const columns = useMemo<StatColumn[]>(() => (active ? active.data.labels.map((lab, i) => ({ index: i, label: lab })) : []), [active]);
  // X joins the list only while a saved pick groups by it (`withPickedXGroup`).
  const xGroup = params.picks?.cols?.group?.[0] === -1;
  const categoricalCols = useMemo<StatColumn[]>(() => {
    const cats = new Set(categoricalChannels(active));
    return withPickedXGroup(columns.filter((c) => cats.has(c.index)), xGroup);
  }, [active, columns, xGroup]);
  const levelCols = useMemo(() => levelChannels(active), [active]); // columns the colour / size pickers read as levels
  const plotted = useMemo(
    () =>
      active ? withXBox(effectiveChannels(active.data, yKeys, xKey, active.channelRoles, seriesOrder), params.picks?.mode ?? "box", params.picks?.dist2Extra, active.id, active.data.metadata, active.data.labels) : [],
    [active, yKeys, xKey, seriesOrder, params.picks?.mode, params.picks?.dist2Extra],
  );
  // The picks (persisted per window) + the columns' defaults/seed/staleness
  // rules — see useStatStagePicks.ts. Declared before the compute effect so
  // its seed effect runs first.
  //
  // Only the MASKED picks are destructured: this hook's math and its returned
  // state both use them (the raw values exist so the mask can be reverted, and
  // are the picks hook's own business).
  const {
    mode, setMode,
    setGroupCol, setGroup2Col,
    valueCol, setValueCol,
    setFacetCol, colorCol, setColorCol,
    effectiveGroupCol, effectiveGroup2Col, effectiveFacetCol,
    dist, setDist, bins, setBins, fit, setFit, barStack, setBarStack, barPercent, setBarLayout, valueRange,
    histCols, setHistCols, cdfY, setCdfY, cdfBand, setCdfBand, rug, setRug, dist2, setDist2, setDist2Extra,
  } = useStatStagePicks({ active, categoricalCols, seed, onSeedConsumed, picks: params.picks, onPicksChange: params.onPicksChange, rows: rawData });
  // P2.6 box 1: the categorical marks (state: useStatMarksState.ts).
  const { marksMode, marks, patchMarks, boxRule, violinBw } = useStatMarksState(mode, params);
  const grouped = effectiveGroupCol != null;
  const splitHist = mode === "histogram" && dist2.histSplit && grouped; // a histogram series per "group by" level
  const splitMarginal = mode === "marginal" && dist2.marginalSplit && grouped; // the marginal's strips split by the "group by" level (its own pick, not the histogram's `histSplit`)
  const facetVar = facetVariant(mode); // the item 20 variants draw one panel per facet level too
  const facetOn = effectiveFacetCol != null && (marksMode != null || facetVar != null);
  const pairedMore = dist2.pairedMore;
  const maskCols = useMemo(() => (mode === "paired" && pairedMore ? [...histCols, ...pairedMore] : histCols), [mode, histCols, pairedMore]); // a paired plot's further columns are masked too
  const { data, log, stamp: logStamp } = useLogMask(rawData, mode, params.axes, dist2.extra.qq?.orientation === "data" || (mode === "lollipop" && dist2.lollipopHoriz), { valueCol, plotted, histCols: maskCols }); // a log value axis leaves out the values at or below zero
  // The marks before the bar data is known: points / summary (all that
  // `wantPoints` / `barRaw` read). The error-bar kind settles below (`rm`).
  const rmBase = useMemo(() => stageMarks(mode, marks, grouped), [mode, marks, grouped]);
  const wantPoints = needsPoints(mode, rmBase);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // Nesting (Group R) applies to the 1-D group list ONLY. Bar builds a
  // category x series MATRIX (lib/barlayout) whose category slots come from a
  // single column, and Q-Q/Histogram do not group at all — so a second factor
  // is inert in those modes. Gated here rather than in the mask because the
  // mask is mode-blind on purpose (it answers "is this pick still valid?",
  // not "does this mode use it?"); the toolbar hides the picker to match, so
  // the two never disagree about what is being shown.
  const nestCol =
    mode === "box" || mode === "violin" || mode === "strip" || isDistGroupMode(mode) ? effectiveGroup2Col : null;
  // P1.4 Color-by: the factor (group, or the nest) whose level colours each glyph.
  const color = useMemo(
    () => (active && marksMode ? statColorOf(active.data, colorCol, effectiveGroupCol, nestCol) : null),
    [active, marksMode, colorCol, effectiveGroupCol, nestCol],
  );

  const groups = useMemo<GroupSpec[]>(() => {
    if (!data || (mode !== "box" && mode !== "violin" && mode !== "strip" && !isDistGroupMode(mode) && !splitHist)) return [];
    return resolveGroups(data, effectiveGroupCol, valueCol, plotted, nestCol);
  }, [data, mode, splitHist, effectiveGroupCol, valueCol, plotted, nestCol]);

  // Indexed groups (JMP_GAP J5 #1/#3): raw finite values + their ORIGINAL
  // dataset row index (`rowIds` maps the analysis view back, so a point's
  // jitter, on screen and in export, never moves when another row is
  // dropped), for the jittered points overlay -- only resolved when actually
  // needed (box's "show points" toggle, or strip mode which always shows
  // points) so an ordinary box/violin render skips this extra pass.
  const indexedGroups = useMemo<IndexedGroupSpec[]>(() => {
    if (!data || !wantPoints) return [];
    return resolveGroupsIndexed(data, effectiveGroupCol, valueCol, plotted, nestCol, rowIds);
  }, [data, rowIds, wantPoints, effectiveGroupCol, valueCol, plotted, nestCol]);

  // In box / violin / strip every plotted channel is a group when no group column is picked, so the value axis
  // is titled over ALL of them (the joint title other multi-channel plots use), not the first alone. Other modes keep their label.
  const channelTitle = channelTitleOf(mode, effectiveGroupCol, plotted, data, splitHist || !data ? [] : histogramColumns(valueCol, histCols, data.labels.length));
  const valueLabel0 = channelTitle ?? columns.find((c) => c.index === valueCol)?.label ?? (valueCol < 0 ? "x" : "value");
  const labelOf = (i: number | null): string | null =>
    i == null ? null : (columns.find((c) => c.index === i)?.label ?? "group");
  // Nested: "lot / wafer", matching the `lot = 1 / wafer = 3` tick convention
  // `statschooser.nestedLabel` writes, so the axis names both factors in the
  // same order and with the same separator the ticks below it use.
  const groupLabel0 =
    effectiveGroupCol != null
      ? [labelOf(effectiveGroupCol), labelOf(nestCol)].filter((l) => l != null).join(" / ")
      : "channel";
  const { valueLabel, groupLabel } = titledLabels(mode, dist2.extra, valueLabel0, groupLabel0); // an Origin page's own axis titles
  // Review finding 4: the STRUCTURAL "is this axis nested" signal, stamped
  // on every draw (`nestLabel`) so a two-tier axis is never inferred from a
  // label's own text (`lib/statMarks.nestedTiers`'s doc).
  const nestLabel = nestCol != null ? labelOf(nestCol) : null;

  // Bar mode (gap #20): a category x series matrix (lib/barlayout), purely
  // local math. Which channels become bars, and their error columns: see
  // useStatBarSeries.ts (figures-audit #8).
  const { barValueChannels, barLabels, barValueLabel, barErrorChannels } = useStatBarSeries(
    active, plotted, valueCol, effectiveGroupCol, nestCol, columns, valueLabel, dist2.extra.yTitle, params.errKeys, params.seriesLabels, !!params.picks?.pageTitles,
  );
  // P2.6 box 1: a grouped bar's points / median need each cell's raw rows.
  const barRaw = mode === "bar" && needsBarRaw(rmBase);
  const barData = useMemo<BarChartData | null>(() => {
    if (!data || mode !== "bar") return null;
    const raw = barRaw ? { rowIds } : null;
    const bd = computeBarData(data, effectiveGroupCol, barValueChannels, barLabels, valueCol, plotted, barValueLabel, raw);
    const withErr = withColumnErrors(bd, data, effectiveGroupCol, barValueChannels, barErrorChannels);
    return barPercent ? percentBars(withErr) : withErr; // Origin's 100 % stack
  }, [data, rowIds, barRaw, mode, effectiveGroupCol, barValueChannels, barLabels, valueCol, plotted, barValueLabel, barErrorChannels, barPercent]);
  const errorColumn = barData?.errorColumn ?? null;
  const rm = useMemo(() => withErrorColumn(rmBase, mode, marks, errorColumn != null), [rmBase, mode, marks, errorColumn]);

  // P2.6 box 2: facet slices computed ONCE, shared by the compute effect and
  // the level axes; and every draw keyed to the grouping inputs it was
  // computed for, so a stale draw is never threaded onto a new axis.
  const slices = useMemo(
    () => (data && effectiveFacetCol != null ? facetSlices(data, effectiveFacetCol) : null),
    [data, effectiveFacetCol],
  );
  const drawKey = useMemo(
    () => ({ data, mode, effectiveGroupCol, nestCol, valueCol, plotted, barValueChannels, effectiveFacetCol, facetVar }),
    [data, mode, effectiveGroupCol, nestCol, valueCol, plotted, barValueChannels, effectiveFacetCol, facetVar],
  );
  const { drawData, drawFacets, fresh: { draw: freshDraw, facets: freshFacets }, setDrawData, setDrawFacets } =
    useStatStageDraws(drawKey);

  useEffect(() => {
    let cancelled = false;
    // A rejected compute still settles BOTH draws for these picks (empty), so a
    // waiting Export ends on the error instead of waiting forever.
    const failed = (e: unknown) => {
      if (cancelled) return;
      setDrawData(null);
      setDrawFacets(null);
      setError(e instanceof Error ? e.message : "statistics computation failed");
    };
    setError(null);
    setNote(null);
    if (!data) {
      setDrawData(null);
      setDrawFacets(null);
      return;
    }

    // Faceted box/violin/strip/bar (GUI_INTERACTION #11), and the item 20 variants: one draw per
    // facet-column level instead of the flat single panel. The flat `draw` stays null while
    // faceted (the StatStageState doc: `exportFigure` reads `drawFacets` instead, #12 slice 4b).
    if (effectiveFacetCol != null && facetOn) {
      setDrawData(null);
      runFacetCompute({
        slices: slices ?? [], marksMode, variant: facetVar, groupCol: effectiveGroupCol, nestCol, nestLabel, valueCol, plotted,
        valueLabel, groupLabel, points: wantPoints ? { rowIds } : null, boxRule, log,
        bar: { channels: barValueChannels, labels: barLabels, valueLabel: barValueLabel, stack: barStack, errChannels: barErrorChannels, raw: barRaw ? { rowIds } : null },
        variantOpts: {
          groupCol: effectiveGroupCol, group2Col: nestCol, parent: data, valueCol, plotted, histCols, splitHist, pairedCi: dist2.pairedCi, pairedMore: dist2.pairedMore, bins, ridgeOverlap: dist2.ridgeOverlap, ridgeEach: dist2.ridgeEach, extra: dist2.extra, log,
          marginal: { kind: dist2.marginal, groupCol: splitMarginal ? effectiveGroupCol : null, colorCol: dist2.marginalColor, sizeCol: dist2.marginalSize, categorical: levelCols },
          side: dist2.violinSide, bw: dist2.ridgeBw, stat: dist2.lollipopStat, sort: dist2.lollipopSort, nestLabel,
          valueLabel: mode === "histogram" || effectiveGroupCol != null ? valueLabel : "value", // the flat draws' own label rule
        },
      }, { cancelled: () => cancelled, set: setDrawFacets, setError, setNote, setBusy, fail: failed });
      return () => {
        cancelled = true;
      };
    }
    setDrawFacets(null);

    if (mode === "box" || mode === "violin" || mode === "strip" || isDistGroupMode(mode)) {
      const finiteGroups = groups.filter((g) => g.values.length > 0);
      if (!finiteGroups.length) {
        setDrawData(null);
        setError("no finite values to group");
        return;
      }
      // Same partition as `finiteGroups` (built from the SAME groupCol/
      // valueCol/plotted), so both filters drop exactly the same levels —
      // index-aligned with `finiteGroups`/`r.boxes` for the renderer.
      const finiteIndexedGroups = indexedGroups.filter((g) => g.points.length > 0);
      const pts = wantPoints ? finiteIndexedGroups : null;
      // The marks themselves (summary, error bars, connect-means, ...) are
      // stamped on after the compute (`withMarks`), so toggling one never
      // re-fetches the box stats.
      setBusy(true);
      if (mode === "box") {
        void computeBoxDraw(finiteGroups, valueLabel, groupLabel, pts, boxRule)
          .then(({ draw, degraded }) => {
            if (cancelled) return;
            setDrawData(withNestLabel(withValueRange(draw, valueRange), nestLabel));
            if (degraded) setNote("backend unavailable — computed locally");
          })
          .catch(failed).finally(() => !cancelled && setBusy(false));
      } else if (mode === "strip") {
        void computeStripDraw(finiteGroups, finiteIndexedGroups, valueLabel, groupLabel, boxRule)
          .then(({ draw, degraded }) => {
            if (cancelled) return;
            setDrawData(withNestLabel(draw, nestLabel));
            if (degraded) setNote("backend unavailable — computed locally");
          })
          .catch(failed).finally(() => !cancelled && setBusy(false));
      } else if (isDistGroupMode(mode)) {
        const ridgeLabel = effectiveGroupCol != null ? valueLabel : "value"; // per-channel groups share no one column
        void (mode === "ridgeline"
          ? computeRidgelineDraw(finiteGroups, ridgeLabel, dist2.ridgeOverlap, dist2.ridgeBw, dist2.ridgeEach, undefined, dist2.extra)
          : computeGroupedDraw(mode, finiteGroups, { side: dist2.violinSide, bw: dist2.ridgeBw, stat: dist2.lollipopStat, sort: dist2.lollipopSort, valueLabel: ridgeLabel, nestLabel })
        )
          .then((draw) => !cancelled && setDrawData(draw))
          .catch(failed).finally(() => !cancelled && setBusy(false));
      } else {
        // Never fabricate a KDE offline — computeViolinDraw itself degrades
        // to the exact same box stats Box mode would show for these groups
        // (its `mode: "box"` on the returned draw IS the degrade signal).
        void computeViolinDraw(finiteGroups, valueLabel, groupLabel, boxRule, violinBw, log)
          .then((draw) => {
            if (cancelled) return;
            const withPoints = pts && (draw.mode === "violin" || draw.mode === "box") ? { ...draw, points: pts } : draw;
            setDrawData(withNestLabel(withValueRange(withPoints, valueRange), nestLabel));
            if (draw.mode === "box") setNote("violin (KDE) unavailable — showing box plot");
          })
          .catch(failed).finally(() => !cancelled && setBusy(false));
      }
    } else if (mode === "bar") {
      // Local/synchronous — no backend call, so no busy/cancelled bookkeeping.
      if (!barData || barData.groups.length === 0) {
        setDrawData(null);
        setError("no finite values to group");
        return;
      }
      setDrawData({ mode: "bar", data: barData, valueLabel: barValueLabel, groupLabel, stacked: barStack, valueRange });
    } else {
      // Q-Q / histogram / CDF: one backend call for the picked column(s).
      setBusy(true);
      computeColumnDraw(mode, data, {
        pareto: { catCol: effectiveGroupCol, valueCol, sum: dist2.paretoSum, table: dist2.paretoTable, valueLabel, groupLabel, extra: dist2.extra },
        paired: { yCol: valueCol, histCols, more: dist2.pairedMore, ci: dist2.pairedCi, look: dist2.extra.pairedLook },
        marginal: { yCol: valueCol, histCols, kind: dist2.marginal, bins, groupCol: splitMarginal ? effectiveGroupCol : null, colorCol: dist2.marginalColor, sizeCol: dist2.marginalSize, categorical: levelCols, extra: dist2.extra },
        sample: { valueCol, histCols, dist, qq: dist2.extra.qq, bins, fit, valueLabel, cdfY, cdfBand, groups: splitHist ? groups : undefined, extra: dist2.extra, log },
      })
        .then((d) => { if (!cancelled) { setDrawData(d); const n = drawNote(d); if (n) setNote(n); } }) // item 20: no server
        .catch(failed)
        .finally(() => !cancelled && setBusy(false));
    }

    return () => {
      cancelled = true;
    };
  }, [
    data,
    mode,
    groups,
    indexedGroups,
    wantPoints,
    barRaw,
    rowIds,
    marksMode,
    valueCol,
    histCols,
    cdfY,
    cdfBand,
    dist2.marginal,
    dist2.ridgeOverlap,
    dist2.ridgeBw,
    dist2.ridgeEach,
    dist2.extra,
    dist2.marginalSize,
    dist2.marginalColor,
    levelCols,
    splitMarginal,
    dist2.violinSide,
    dist2.lollipopStat,
    dist2.lollipopSort,
    dist2.pairedCi,
    dist2.pairedMore,
    dist2.paretoSum,
    dist2.paretoTable,
    boxRule, violinBw, log,
    splitHist,
    dist,
    bins,
    fit,
    valueLabel,
    groupLabel,
    barData,
    barValueLabel,
    barStack,
    valueRange,
    effectiveFacetCol,
    facetOn,
    facetVar,
    effectiveGroupCol,
    nestCol,
    nestLabel,
    plotted,
    barValueChannels,
    barLabels,
    barErrorChannels,
    slices,
    setDrawData,
    setDrawFacets,
  ]);

  // P2.6 box 2: thread the draws onto the full category axis (empty slots,
  // n captions) and build the notice — decoration only, see statStageLevels.
  // The axes depend on the data + picks alone, so they are memoized apart.
  const axes = useMemo(() => levelAxes({
    active, data, window: rowWindow, mode, groupCol: effectiveGroupCol, group2Col: nestCol, valueCol, plotted, barValueChannels, slices,
    facetCol: marksMode ? effectiveFacetCol : null,
  }), [active, data, rowWindow, mode, marksMode, effectiveGroupCol, nestCol, valueCol, plotted, barValueChannels, effectiveFacetCol, slices]);
  const levels = useMemo(
    // grouped by X (an Origin column chart's rows): a row with no Y is no category
    () => applyLevels(axes, { hideEmpty: hideEmpty || effectiveGroupCol === -1, showN, color }, drawData, drawFacets, { draw: freshDraw, facets: freshFacets }),
    [axes, hideEmpty, showN, color, drawData, drawFacets, freshDraw, freshFacets, effectiveGroupCol],
  );
  const live = useLegendObjects(useMemo(() => withLiveLayout(levels.draw, data, axes, dist2.extra, active?.id, rm), [levels.draw, data, axes, dist2.extra, active?.id, rm])); // an Origin page's tick rule, read off the drawn columns
  const marked = useMemo(() => withMarks(live, levels.drawFacets, rm), [live, levels, rm]);
  // Gap audit 8 lane SIG: significance brackets / letters (opt-in; useStatComparisons.ts).
  const cmp = useStatComparisons({
    mode, marks: rm, draw: marked.draw, faceted: effectiveFacetCol != null && !!marksMode, groups, data,
    groupCol: effectiveGroupCol, valueCol, plotted, barSeries: barValueChannels.length, barStack,
  });
  // Rug ticks (histogram / CDF): stamped on the settled draw, so toggling them never refetches.
  const rugged = useStampedDraw(cmp.draw, data, histCols, valueCol, rug, dist2); // + the item 20 options (statDist3Stamp)
  const stampedFacets = useStampedFacets(marked.drawFacets, dist2); // the same options on every panel
  const broken = useBrokenDraw(rugged, params.yBreaks); // the plot's Y-axis breaks, on the plots whose value axis is Y
  const rightSpec = useRightAxisSpec(mode, effectiveGroupCol != null, facetOn ? slices : null, plotted, valueCol, groups, dist2.extra); // F-975, F-985
  const shown = useAxisStamp(broken, stampedFacets, mode, params.axes, logStamp, rightSpec); // + the page's axis settings (lib/statAxisView)
  // P2.6 box 1: the error-bar footnote, from the SAME draws the screen shows.
  const errorNote = useMemo(() => figureErrorNote(shown.draw, shown.drawFacets), [shown]);
  const gate = useMixedUnitGate(mode, effectiveGroupCol, plotted, barValueChannels, data, error, shown); // channels of different units on one value axis: refuse, say why

  // Export reads ONE settled render: while the draw this mode reads is pending
  // it waits for the fresh one (useStatStageExport.ts), never mixing the two;
  // a box/violin/strip/bar `error` ends it unexported (Q-Q/histogram re-derive).
  const drawPending = facetOn ? !freshFacets : !freshDraw;
  const exportFigure = useStatStageExport(drawPending, data ? {
    data, mode, draw: shown.draw, drawFacets: shown.drawFacets, groups, indexedGroups, valueCol,
    valueLabel, groupLabel, barValueLabel, barStack, dist, qq: dist2.extra.qq, bins, fit, histCols, marks: rm, cdfY, cdfBand, rug,
    showN, caveat: levels.notice?.caveat ?? null, errorNote, nestLabel,
  } : null, marksMode || (facetOn && facetVar) ? gate.error : null);

  return {
    hasData: !!active, mode, setMode, columns, plotted,
    categoricalCols,
    levelCols,
    groupCol: effectiveGroupCol,
    setGroupCol,
    // The MASKED nest, not the mode-gated `nestCol`: switching to Bar and back
    // must not silently forget the user's second factor, and the toolbar hides
    // the picker in Bar rather than showing it emptied.
    group2Col: effectiveGroup2Col,
    setGroup2Col,
    valueCol,
    setValueCol,
    dist,
    setDist,
    bins,
    setBins,
    fit,
    setFit,
    histCols,
    setHistCols,
    cdfY,
    setCdfY,
    cdfBand,
    setCdfBand,
    rug,
    setRug,
    dist2,
    setDist2,
    setDist2Extra,
    barStack,
    setBarStack,
    barPercent,
    setBarLayout,
    marks: rm,
    errorColumn,
    setMarks: patchMarks,
    facetCol: effectiveFacetCol,
    setFacetCol,
    colorCol: color?.col ?? null,
    setColorCol,
    busy, note, error: gate.error,
    groupNotice: levels.notice,
    errorNote: [errorNote, cmp.note].filter(Boolean).join("\n") || null,
    comparisons: { error: cmp.error, labels: cmp.labels },
    draw: gate.draw,
    drawFacets: gate.drawFacets,
    exportFigure,
    axes,
    barValueChannels,
  };
}

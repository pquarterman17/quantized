// Stat Stage — WHAT IS PICKED: the plot type, the five column picks (group,
// nested second group, value, facet, colour-by) and the Q-Q / histogram / bar
// options, plus the three rules that govern the columns: how they default per
// dataset, how a cross-panel "send to stage" overrides them, and how a pick
// goes stale.
//
// Extracted from `useStatStage.ts` (Group R) because that hook sat exactly at
// its 704-line pin and this is the cohesive unit the nested second factor
// touches.
//
// PERSISTED PER WINDOW (2026-10-01). The picks are the window's
// `PlotView.statPicks` (sanitized on load by `lib/plotviewSanitize`), so they
// ride every window snapshot, undo entry and `.dwk`. They used to be
// `useState` here, and File ▸ Save workspace + reopen came back in box mode
// with default columns. The caller passes the saved picks and a writer (the
// focused stage: the live store field and `store/statLevelOptions.
// setStatPicks`; a background window: its own view's picks, no writer).
// With neither, the hook keeps them itself (a bare hook in a test).
//
// The columns are DERIVED, not reset. They used to be reset to the dataset's
// defaults by an effect on `active?.id`, which also ran on the first render
// after a reopen and would have wiped what the file restored. Now a saved
// column is `[index, label]`, and `lib/statPicks.resolveStatCols` resolves the
// set against whatever dataset is showing: kept while every saved column is
// still there, the dataset's defaults otherwise (and while nothing is saved).
// The reset's own reason (an index from another dataset names a different
// column) is exactly the case the label check catches.
//
//   * the seed: a "send to stage" writes ALL the column picks at once,
//     labelled from the dataset showing when it lands, so it always wins.
//   * the staleness mask then reads over the top of the resolved picks. It is
//     pure and writes nothing (`lib/statstage.maskStaleCategoricalPicks`),
//     which is exactly why the RAW picks survive an override being reverted.
//
// NOT here: the box/strip mark toggles (`PlotView.statMarks`, per mode).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MODE_SEED } from "../../lib/plotTypes";
import type { StatPicks } from "../../lib/plotviewSanitize";
import type { CdfY, RugPick } from "../../lib/statCdf";
import { cleanDist2Extra, mergeDist2Extra, type Dist2Extra } from "../../lib/statDist2Extra";
import { defaultStatCols, resolveStatCols, statColRef, statColRefs, type StatCols } from "../../lib/statPicks";
import { maskStaleCategoricalPicks, type StatMode } from "../../lib/statstage";
import type { DataStruct, Dataset } from "../../lib/types";
import { autoParetoSum } from "./statParetoAuto";
import { followColumn } from "../workshops/useFollowColumnPicks";
import type { StatStageSeed } from "../../store/useApp";

/** The item 20 modes' options (marginal strips and size column, ridgeline overlap / bandwidth / per-ridge scale, half / split
 *  violin, paired CI, lollipop, stacked histogram), with their defaults. */
export type Dist2Picks = Required<
  Pick<StatPicks, "marginal" | "ridgeOverlap" | "ridgeBw" | "violinSide" | "pairedCi" | "lollipopStat" | "lollipopSort" | "histStack" | "violinMarks" | "pairedDirection" | "lollipopHoriz" | "histSplit" | "violinMean" | "violinRain" | "pairedTol" | "histPercent" | "lollipopWhisker" | "lollipopCaps" | "ridgeShared" | "ridgeEach" | "marginalSplit" | "paretoSum" | "paretoTable">
> & Pick<StatPicks, "marginalSize" | "marginalColor" | "histSide" | "pairedMore"> & { // histSide / pairedMore optional: a fixture without them reads as overlaid/stacked, a pair
  /** `paretoSum` was not picked and the sheet is already tallied, so it reads as "Sum of" (`statParetoAuto`): the stage's note says so and offers "Count rows". */
  paretoAuto?: boolean;
  /** The opt-in marginal bin width and ridgeline colours / legend / x title, validated (`lib/statDist2Extra`); change it with `setDist2Extra`. */
  extra: Dist2Extra;
};

export interface StatStagePicks {
  mode: StatMode;
  setMode: (m: StatMode) => void;
  /** RAW picks — what the toolbar `<select>`s show. */
  groupCol: number | null;
  setGroupCol: (i: number | null) => void;
  group2Col: number | null;
  setGroup2Col: (i: number | null) => void;
  valueCol: number;
  setValueCol: (i: number) => void;
  facetCol: number | null;
  setFacetCol: (i: number | null) => void;
  /** P1.4 Color-by: which grouping factor colours the glyphs (`lib/statColor`). */
  colorCol: number | null;
  setColorCol: (i: number | null) => void;
  /** MASKED picks — what the grouping/faceting math must use. Never a column
   *  that has stopped reading as categorical, and (for `group2Col`) never a
   *  nesting that would be degenerate. See `maskStaleCategoricalPicks`. */
  effectiveGroupCol: number | null;
  effectiveGroup2Col: number | null;
  effectiveFacetCol: number | null;
  dist: string;
  setDist: (d: string) => void;
  bins: string;
  setBins: (b: string) => void;
  fit: string | null;
  setFit: (f: string | null) => void;
  barStack: boolean;
  setBarStack: (s: boolean) => void;
  /** A stacked bar normalised to 100 % per category (needs `barStack`). */
  barPercent: boolean;
  /** Grouped / stacked / 100 % stacked in one write. */
  setBarLayout: (l: "grouped" | "stacked" | "percent") => void;
  /** The value axis's saved range (an Origin layer's Y range), else null. */
  valueRange: [number, number] | null;
  /** Extra columns a histogram bins with the value column (shared edges). */
  histCols: number[];
  setHistCols: (c: number[]) => void;
  /** CDF plot (item 20): Y scale, the DKW band, and the rug option shared with
   *  the histogram. */
  cdfY: CdfY;
  setCdfY: (y: CdfY) => void;
  cdfBand: boolean;
  setCdfBand: (b: boolean) => void;
  rug: RugPick | undefined;
  setRug: (patch: RugPick) => void;
  /** Marginal plot / ridgeline options (item 20). */
  dist2: Dist2Picks;
  setDist2: (patch: Partial<Dist2Picks>) => void;
  setDist2Extra: (patch: Partial<Dist2Extra>) => void;
}

// A stable empty list: `histCols` is an effect dependency of the draw compute,
// so a fresh `[]` per render would re-fire it forever (setBusy -> render -> new []).
const NO_HIST_COLS: number[] = [];
const NO_LABELS: readonly string[] = [];

export interface UseStatStagePicksParams {
  active: Dataset | null;
  /** The channels that read as categorical, in channel order — the option
   *  list the group/nest/facet pickers are built from, and the set the
   *  staleness mask checks against. */
  categoricalCols: readonly { index: number }[];
  seed: StatStageSeed | null;
  onSeedConsumed: () => void;
  /** The window's saved picks, and the writer that maps them to the next
   *  (persisted + one undo entry). Both absent = hook-local picks. */
  picks?: StatPicks | null;
  onPicksChange?: (update: (p: StatPicks) => StatPicks, label?: string) => void;
  /** The rows the draw reads (the analysis view): the Pareto's tally check looks at the same rows the bars will. */
  rows?: DataStruct | null;
}

/** The default columns, fixed per dataset ID: a channelTypes override, a rename or an added column leaves them on the
 *  columns they named (the staleness mask hides an overridden group; it does not move). They are worked out again only
 *  for another dataset, or when a delete or reimport removes one of those columns. */
function useStatDefaultCols(active: Dataset | null): StatCols {
  const held = useRef<{ id?: string; labels: readonly string[]; cols: StatCols } | null>(null);
  const was = held.current;
  const labels = active?.data.labels ?? NO_LABELS;
  if (was && was.id === active?.id && was.labels === labels) return was.cols;
  let cols: StatCols | null = null;
  if (was && was.id === active?.id && was.labels.length > 0) {
    const group = was.cols.group === null ? null : followColumn(was.labels, labels, was.cols.group);
    const value = followColumn(was.labels, labels, was.cols.value);
    const lost = (was.cols.group !== null && group === null) || value === null;
    if (!lost) cols = group === was.cols.group && value === was.cols.value ? was.cols : { ...was.cols, group, value };
  }
  cols ??= defaultStatCols(active);
  held.current = { id: active?.id, labels, cols };
  return cols;
}

export function useStatStagePicks(params: UseStatStagePicksParams): StatStagePicks {
  const { active, categoricalCols, seed, onSeedConsumed, onPicksChange } = params;

  const [localPicks, setLocalPicks] = useState<StatPicks>({});
  const picks = params.picks ?? localPicks;
  const extra = useMemo(() => cleanDist2Extra(picks.dist2Extra), [picks.dist2Extra]); // stable: a draw effect depends on it
  // A write that changes nothing hands back the SAME object, which both
  // writers treat as a no-op (no re-render, no undo entry): the seed effect
  // re-runs whenever its callback identity changes, and must settle.
  const write = useCallback(
    (update: (p: StatPicks) => StatPicks, label?: string) => {
      const settled = (p: StatPicks) => {
        const next = update(p);
        return JSON.stringify(next) === JSON.stringify(p) ? p : next;
      };
      if (onPicksChange) onPicksChange(settled, label);
      else setLocalPicks(settled);
    },
    [onPicksChange],
  );

  const defaults = useStatDefaultCols(active);
  const cols = useMemo(() => resolveStatCols(active, picks.cols, defaults), [active, picks.cols, defaults]);

  // An Origin layer's saved Y range (`valueRange`) fits the bars it was saved
  // with: a pick that changes what the bars are (a column, the layout, a
  // "send to statistics") drops it, back to autoscale, so a 100 % chart's
  // 0..100 never clips the raw stack it is switched to. Undo restores it.
  const freed = (p: StatPicks): StatPicks => {
    if (p.valueRange === undefined) return p;
    const out = { ...p };
    delete out.valueRange;
    return out;
  };

  // One column pick: re-resolve the CURRENT saved set (not this render's) so
  // two picks in one tick compose, then save all five labelled from `active`.
  const setCol = (key: keyof StatCols) => (i: number | null) =>
    write((p) => {
      const now = statColRefs(active, resolveStatCols(active, p.cols, defaults));
      const cols = { ...now, [key]: i == null ? null : statColRef(active, i) };
      return JSON.stringify(cols) === JSON.stringify(p.cols) ? p : { ...freed(p), cols };
    }, "pick statistics column");
  const setPick = <K extends "mode" | "dist" | "bins" | "fit" | "barStack" | "cdfY" | "cdfBand">(key: K) => (v: StatPicks[K]) =>
    write((p) => (p[key] === v ? p : { ...(key === "barStack" || key === "mode" ? freed(p) : p), [key]: v }), "change statistics plot");

  // Cross-panel hook: the Graph Builder hands over the mode + pickers for a
  // box/violin/bar spec it "sent to stage" (mirrors the reflectivity SLD seed).
  useEffect(() => {
    if (!seed) return;
    // CLEARED unless sent, not left alone: a `StatStageSeed` fully specifies
    // its grouping. Its only second factor is a Color pick on another column
    // (P1.4), which nests the plot by that column; leaving a previously picked
    // nest in place would split the sent plot by a column the sender never named.
    const sent: StatCols = {
      group: seed.groupCol,
      group2: seed.group2Col ?? null,
      value: seed.valueCol,
      facet: seed.facetCol ?? null,
      color: seed.colorCol ?? null,
    };
    write((p) => ({ ...freed(p), mode: seed.mode, cols: statColRefs(active, sent) }), "send to statistics");
    onSeedConsumed();
    // `active` only labels the sent columns: the seed is consumed above, so a dataset change re-sends nothing.
  }, [seed, onSeedConsumed, write, active]);

  // BUG-004 (BUGS_AND_ISSUES.md): mask a stale groupCol/group2Col pick back to
  // null once its column stops reading as categorical (a channelTypes override
  // landed after the pick was made) — applied to BOTH the exposed picker value
  // and the grouping math, not display-only. `facetCol` is deliberately NOT
  // masked. See lib/statstage.ts's maskStaleCategoricalPicks for the full
  // reasoning, including why the two behave differently.
  const effective = maskStaleCategoricalPicks(cols.group, cols.facet, categoricalCols, cols.group2);
  // An unset "bars" pick on a Pareto of an already-tallied sheet reads as "Sum of" (`statParetoAuto`); a pick the user made wins.
  const { mode: pickedMode, paretoSum: pickedSum } = picks;
  const rows = params.rows ?? active?.data ?? null;
  const paretoAuto = useMemo(
    () => pickedMode === "pareto" && pickedSum === undefined && autoParetoSum(rows, effective.groupCol, cols.value),
    [pickedMode, pickedSum, rows, effective.groupCol, cols.value],
  );

  return {
    mode: picks.mode ?? "box",
    // A CDF / marginal / ridgeline save always carries its own picks (never
    // sparse; `MODE_SEED`): an older build that drops the mode is then refused
    // the file instead of showing a box plot.
    setMode: (m) => write((p) => (p.mode === m ? p : { ...MODE_SEED[m], ...p, mode: m }), "change statistics plot"),
    groupCol: cols.group,
    setGroupCol: setCol("group"),
    group2Col: cols.group2,
    setGroup2Col: setCol("group2"),
    valueCol: cols.value,
    setValueCol: setCol("value"),
    facetCol: cols.facet,
    setFacetCol: setCol("facet"),
    colorCol: cols.color,
    setColorCol: setCol("color"),
    effectiveGroupCol: effective.groupCol,
    effectiveGroup2Col: effective.group2Col,
    effectiveFacetCol: effective.facetCol,
    dist: picks.dist ?? "norm",
    setDist: setPick("dist"),
    bins: picks.bins ?? "fd",
    setBins: setPick("bins"),
    fit: picks.fit ?? null,
    setFit: setPick("fit"),
    barStack: picks.barStack ?? false,
    setBarStack: setPick("barStack"),
    barPercent: !!picks.barStack && !!picks.barPercent,
    setBarLayout: (l) =>
      write((p) => {
        const now = p.barPercent && p.barStack ? "percent" : p.barStack ? "stacked" : "grouped";
        return now === l ? p : { ...freed(p), barStack: l !== "grouped", barPercent: l === "percent" };
      }, "change statistics plot"),
    valueRange: picks.valueRange ?? null,
    cdfY: picks.cdfY ?? "proportion",
    setCdfY: setPick("cdfY"),
    cdfBand: picks.cdfBand ?? false,
    setCdfBand: setPick("cdfBand"),
    rug: picks.rug,
    setRug: (patch) => write((p) => ({ ...p, rug: { ...p.rug, ...patch } }), "change statistics plot"),
    dist2: {
      marginal: picks.marginal ?? "histogram", ridgeOverlap: picks.ridgeOverlap ?? 1, ridgeBw: picks.ridgeBw ?? "scott",
      violinSide: picks.violinSide ?? "half", pairedCi: picks.pairedCi ?? false, lollipopStat: picks.lollipopStat ?? "mean",
      lollipopSort: picks.lollipopSort ?? "none", histStack: picks.histStack ?? false, histSide: picks.histSide ?? false, pairedMore: picks.pairedMore,
      violinMarks: picks.violinMarks ?? "none", pairedDirection: picks.pairedDirection ?? false,
      lollipopHoriz: picks.lollipopHoriz ?? false, histSplit: picks.histSplit ?? false,
      violinMean: picks.violinMean ?? false, violinRain: picks.violinRain ?? false, pairedTol: picks.pairedTol ?? 0,
      histPercent: picks.histPercent ?? false, lollipopWhisker: picks.lollipopWhisker ?? "none", lollipopCaps: picks.lollipopCaps ?? false, ridgeShared: picks.ridgeShared ?? false, paretoSum: picks.paretoSum ?? paretoAuto, paretoAuto, paretoTable: picks.paretoTable ?? false,
      ridgeEach: picks.ridgeEach ?? false, marginalSplit: picks.marginalSplit ?? false, marginalSize: picks.marginalSize, marginalColor: picks.marginalColor,
      extra,
    },
    setDist2Extra: (patch) => write((p) => ({ ...p, dist2Extra: mergeDist2Extra(p.dist2Extra, patch) }), "change statistics plot"),
    setDist2: (patch) => write((p) => ({ ...p, ...patch }), "change statistics plot"),
    histCols: picks.histCols ?? NO_HIST_COLS,
    setHistCols: (c) =>
      write((p) => {
        const { histCols: _drop, ...rest } = p;
        return c.length ? { ...rest, histCols: c } : rest;
      }, "change statistics plot"),
  };
}

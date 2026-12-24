// Fit Y by X workbench (JMP_GAP_PLAN J3) — state hook. Picks an X and a Y
// column from the active dataset and dispatches on their modeling types
// (lib/modeling.channelModelingType), the JMP "Fit Y by X" behavior:
//   categorical X x continuous Y -> oneway ANOVA (+ Levene, Tukey >2 levels,
//     recommend_test hint)
//   continuous X x continuous Y  -> bivariate linear/poly regression
//   categorical X x categorical Y -> contingency table (chi-square
//     independence, Fisher exact on 2x2)
// Reads the dataset's ANALYSIS view (lib/rowstate.analysisData) so excluded
// rows (#50) drop from every leg — the row-state chokepoint (architecture
// guard #11). Category labels resolve the same way bar charts/facets do
// (lib/barlayout.categoryLevels/resolveCategoryLabels) so they match plots.
//
// JMP_GAP_PLAN J7 ("By" role): an optional By column runs the SAME dispatch
// (components/workshops/fityx/runLeg.ts) once per level of a categorical
// column (components/workshops/useByPartition.ts, shared with Distribution),
// on the ALREADY-analysis-view `data` partitioned into per-level DataStructs
// — guard #11 is satisfied upstream, By only partitions rows that already
// passed exclusions/the local filter. A level too small for its leg's own
// minimums (runLeg's thrown "need at least …" errors) surfaces as an honest
// "not enough data (n=…)" line instead of an error toast/crash.

import { useEffect, useMemo, useState } from "react";

import { reportEmit } from "../../../lib/api";
import { fmtNum } from "../../../lib/format";
import { channelModelingType, isCategorical } from "../../../lib/modeling";
import { type AnalysisInputs } from "../../../lib/analysisInputs";
import { lazyLineage } from "../../../lib/bookData";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { toast } from "../../../store/toasts";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { useSubsetInputs } from "../analysisselection/useSubsetInputs";
import { colValues, fitYByXKind, groupsForOneway, InsufficientDataError, runLeg } from "./runLeg";
import type { BivariateResult, ContingencyResult, FitYByXKind, OnewayResult } from "./runLeg";
import { fitYByXLegRecords } from "./fitYByXReport";
import type { ToolResultBook } from "../resultbook/useToolResultBook";
import { useFitYByXResultBridge } from "./useFitYByXResultBridge";
import { type ByColumnOption, type ByLevel, useByPartition } from "../useByPartition";
import { useGroupableActive } from "../useGroupableActive";
import { useFollowColumnPicks } from "../useFollowColumnPicks";

export type { BivariateResult, ContingencyResult, FitYByXKind, OnewayGroup, OnewayResult } from "./runLeg";

export interface FitYByXColumn {
  index: number;
  label: string;
}

/** One By level's landed (or failed) leg result, keyed by that level's
 *  label — the report/render unit for JMP_GAP_PLAN J7. */
export interface FitYByXLevelResult {
  label: string;
  n: number;
  oneway?: OnewayResult;
  bivariate?: BivariateResult;
  contingency?: ContingencyResult;
  /** Set instead of a result when the level had too few rows/levels for
   *  this leg — an honest line, not a thrown error. */
  error: string | null;
}

export interface FitYByXState {
  hasData: boolean;
  /** What is analysed, under the shared input contract. */
  inputs: AnalysisInputs;
  datasetId: string | null;
  columns: FitYByXColumn[];
  xCol: number;
  yCol: number;
  setXCol: (i: number) => void;
  setYCol: (i: number) => void;
  xLabel: string;
  yLabel: string;
  kind: FitYByXKind;
  /** Polynomial order for the bivariate leg (1 = linear). Ignored elsewhere. */
  order: number;
  setOrder: (order: number) => void;
  /** Bivariate leg's band kind (JMP_GAP J3 residual: confidence = mean-
   *  response, prediction = new-observation). Ignored elsewhere. */
  bandInterval: "confidence" | "prediction";
  setBandInterval: (interval: "confidence" | "prediction") => void;
  busy: boolean;
  error: string | null;
  oneway: OnewayResult | null;
  bivariate: BivariateResult | null;
  contingency: ContingencyResult | null;
  reportBusy: boolean;
  toReport: () => Promise<void>;
  canSaveResult: boolean;
  saveResult: () => string | null;
  /** The in-tool result book's actions (lane RB4). */
  book: ToolResultBook;
  // ── "By" grouping (JMP_GAP J7) ──────────────────────────────────────────
  byOptions: ByColumnOption[];
  byCol: number | null;
  setByCol: (i: number | null) => void;
  byLevels: ByLevel[];
  /** Uncapped level count — > byLevels.length means the partition was
   *  truncated at BY_MAX_LEVELS and the panel must say so. */
  byTotalLevels: number;
  byResults: FitYByXLevelResult[];
  byBusy: boolean;
}

const NO_RESULTS: FitYByXLevelResult[] = [];

/** First channel that reads as categorical (nominal/ordinal), or null. */
function firstCategorical(active: ReturnType<typeof useActiveDataset>): number | null {
  if (!active) return null;
  for (let i = 0; i < active.data.labels.length; i++) {
    if (isCategorical(channelModelingType(active, i))) return i;
  }
  return null;
}

/** First continuous channel that isn't `avoid`, or the first channel, or 0. */
function firstContinuous(active: ReturnType<typeof useActiveDataset>, avoid: number): number {
  if (!active) return 0;
  const n = active.data.labels.length;
  for (let i = 0; i < n; i++) {
    if (i !== avoid && !isCategorical(channelModelingType(active, i))) return i;
  }
  for (let i = 0; i < n; i++) if (i !== avoid) return i;
  return 0;
}

export function useFitYByX(): FitYByXState {
  const active = useActiveDataset();
  // The sheet's CSV text columns join the channels as X / Y / By columns (see useGroupableActive); the
  // defaults, the saved result and its fingerprint stay on the real sheet.
  const grouped = useGroupableActive();
  const setStatus = useApp((s) => s.setStatus);
  const [reportBusy, setReportBusy] = useState(false);
  const [queuedReport, setQueuedReport] = useState<{ key: string; id: string; lineage: string | null } | null>(null);
  const [order, setOrder] = useState(1);
  const [bandInterval, setBandInterval] = useState<"confidence" | "prediction">("confidence");

  const columns = useMemo<FitYByXColumn[]>(() => {
    if (!grouped) return [];
    const xName = String(grouped.data.metadata?.["x_column_name"] ?? "x");
    return [
      { index: -1, label: xName },
      ...grouped.data.labels.map((lab, i) => ({ index: i, label: lab })),
    ];
  }, [grouped]);

  const [xCol, setXCol] = useState<number>(() => firstCategorical(active) ?? 0);
  const [yCol, setYCol] = useState<number>(() => firstContinuous(active, firstCategorical(active) ?? 0));
  // A column added/removed under a pick follows it by label (../useFollowColumnPicks).
  useFollowColumnPicks(grouped, (follow) => {
    const x = follow(xCol) ?? firstCategorical(active) ?? 0;
    const y = follow(yCol) ?? firstContinuous(active, x);
    if (x !== xCol) setXCol(x);
    if (y !== yCol) setYCol(y);
  });

  // The shared input contract (lib/analysisInputs): the active worksheet's
  // analysis view; selected rows and the plot range are not read. A lazy
  // Origin preview is refused (nothing is computed on it); the hook requests
  // the full load and the leg runs once the real rows land.
  // The tool's own subset range (rows only: the factor is no numeric X), not another window's.
  const inputs = useSubsetInputs("fit-y-by-x", { noun: "Fit Y by X range", min: 3 }, { xKey: xCol, yKeys: [yCol], textGroups: true, noX: false });
  const data = inputs.ok ? inputs.data : null;

  // JMP_GAP J7 — By-column partitioning. `data` is already the analysis
  // view (guard #11), so every level below is post-exclusion/-filter too.
  // The By candidate list excludes whichever columns are already X/Y —
  // grouping by the very column already driving the leg would be redundant
  // (every level would just re-derive one X group).
  const byColumns = useMemo(() => columns.filter((c) => c.index !== xCol && c.index !== yCol), [columns, xCol, yCol]);
  const byPartition = useByPartition(grouped, data, byColumns);
  const [byBusy, setByBusy] = useState(false);

  // A By column picked before X/Y changed underneath it (now colliding with
  // the new X or Y) resets to none rather than silently partitioning by a
  // column that no longer appears in `byOptions`.
  useEffect(() => {
    if (byPartition.byCol === xCol || byPartition.byCol === yCol) byPartition.setByCol(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- byPartition omitted: By's options exclude X/Y, only an X/Y change collides
  }, [xCol, yCol]);

  const labelOf = (i: number) => columns.find((c) => c.index === i)?.label ?? (i < 0 ? "x" : `col ${i}`);
  const xLabel = labelOf(xCol);
  const yLabel = labelOf(yCol);
  const byLabel = byPartition.byOptions.find((column) => column.index === byPartition.byCol)?.label ?? null;

  const kind: FitYByXKind = fitYByXKind(grouped, xCol, yCol);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Each result is stamped with the inputs object it was computed for and
  // read back only while that object is current. "→ Report" titles itself from
  // the current picks, so a pick change mid-compute must never ship the
  // previous pick's numbers (the useVariability pattern).
  const legKey = useMemo(() => ({ data, kind, xCol, yCol, order, bandInterval }), [data, kind, xCol, yCol, order, bandInterval]);
  const byKey = useMemo(() => ({ legKey, levels: byPartition.levels }), [legKey, byPartition.levels]);
  const [legFor, setLegFor] = useState<{ key: object; leg: Awaited<ReturnType<typeof runLeg>> } | null>(null);
  const [byFor, setByFor] = useState<{ key: object; results: FitYByXLevelResult[] } | null>(null);
  const leg = legFor?.key === legKey ? legFor.leg : null;
  const oneway = leg?.oneway ?? null;
  const bivariate = leg?.bivariate ?? null;
  const contingency = leg?.contingency ?? null;
  const byResults = byFor?.key === byKey ? byFor.results : NO_RESULTS;

  useEffect(() => {
    if (!data || kind === "unsupported") {
      setLegFor(null);
      setError(
        kind === "unsupported"
          ? "categorical Y against a continuous X isn't supported here (JMP maps that to a logistic fit)"
          : null,
      );
      return;
    }
    let cancelled = false;
    setBusy(true);
    setError(null);
    runLeg(data, kind, xCol, yCol, order, bandInterval)
      .then((landed) => {
        if (!cancelled) setLegFor({ key: legKey, leg: landed });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "analysis failed");
        setLegFor(null);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [legKey, data, kind, xCol, yCol, order, bandInterval]);

  // JMP_GAP J7 — the SAME dispatch, once per By level. A level too small
  // for this leg (runLeg's thrown "need at least …" errors) reports an
  // honest "not enough data" line instead of surfacing as an error.
  useEffect(() => {
    if (byPartition.levels.length === 0 || kind === "unsupported") {
      setByFor(null);
      setByBusy(false);
      return;
    }
    let cancelled = false;
    setByBusy(true);
    void Promise.all(
      byPartition.levels.map(async (lvl): Promise<FitYByXLevelResult> => {
        try {
          const leg = await runLeg(lvl.data, kind, xCol, yCol, order, bandInterval);
          return { label: lvl.label, n: lvl.data.time.length, ...leg, error: null };
        } catch (e) {
          if (!(e instanceof InsufficientDataError)) throw e;
          return {
            label: lvl.label,
            n: lvl.data.time.length,
            error: `not enough data (n=${lvl.data.time.length})`,
          };
        }
      }),
    )
      .then((results) => {
        if (!cancelled) setByFor({ key: byKey, results });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setByFor(null);
          setError(e instanceof Error ? e.message : "analysis failed");
        }
      })
      .finally(() => {
        if (!cancelled) setByBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [byKey, byPartition.levels, kind, xCol, yCol, order, bandInterval]);

  const reportKey = JSON.stringify({
    datasetId: active?.id ?? null,
    xCol,
    yCol,
    order,
    bandInterval,
    byCol: byPartition.byCol,
  });

  // A lazy Origin preview is refused by the shared resolver; `useAnalysisInputs`
  // is already loading the full book, so the report QUEUES on the resolver's own
  // state (the effect below) instead of fetching the book a second way.
  function queuePendingReport(): boolean {
    if (inputs.ok || !inputs.dataset || (inputs.code !== "pending" && inputs.code !== "load-failed")) return false;
    const { dataset } = inputs;
    if (inputs.code === "load-failed") {
      // Say the real cause and re-kick the single-flight load.
      useApp.getState().ensureBookData(dataset.id);
      setStatus(`Could not create the report because the full dataset failed to load (${inputs.reason})`, "danger");
      return true;
    }
    setQueuedReport({ key: reportKey, id: dataset.id, lineage: lazyLineage(dataset) });
    setReportBusy(true);
    setStatus(`Loading full data for "${dataset.name}" — report will continue automatically`);
    return true;
  }

  async function toReport(recompute = false): Promise<void> {
    if (!active) return;
    if (queuePendingReport()) return;
    setReportBusy(true);
    try {
      const refs = [{ kind: "dataset", id: active.id, name: active.name }];
      let title: string;
      let records: Record<string, unknown>[];
      let caption: string | undefined;
      let reportOneway = oneway;
      let reportBivariate = bivariate;
      let reportContingency = contingency;
      let reportByResults = byResults;

      // A queued report must not reuse results computed from the preview.
      // Re-run the selected leg against the resolved analysis view before
      // constructing records; ordinary clicks keep using the landed result.
      if (recompute && data) {
        if (byPartition.levels.length > 0) {
          reportByResults = await Promise.all(byPartition.levels.map(async (lvl): Promise<FitYByXLevelResult> => {
            try {
              const leg = await runLeg(lvl.data, kind, xCol, yCol, order, bandInterval);
              return { label: lvl.label, n: lvl.data.time.length, ...leg, error: null };
            } catch (e) {
              if (!(e instanceof InsufficientDataError)) throw e;
              return { label: lvl.label, n: lvl.data.time.length, error: `not enough data (n=${lvl.data.time.length})` };
            }
          }));
        } else {
          const leg = await runLeg(data, kind, xCol, yCol, order, bandInterval);
          reportOneway = leg.oneway ?? null;
          reportBivariate = leg.bivariate ?? null;
          reportContingency = leg.contingency ?? null;
        }
      }

      if (byPartition.levels.length > 0) {
        const byLabel = byPartition.byOptions.find((c) => c.index === byPartition.byCol)?.label ?? "level";
        title = `${yLabel} by ${xLabel} — ${kind} — by ${byLabel}`;
        records = reportByResults.flatMap((r) => (r.error ? [] : fitYByXLegRecords(kind, r, r.label)));
        if (records.length === 0) {
          setReportBusy(false);
          return;
        }
      } else if (kind === "oneway" && reportOneway) {
        title = `${yLabel} by ${xLabel} — oneway`;
        records = fitYByXLegRecords(kind, { oneway: reportOneway });
        caption = `ANOVA F=${fmtNum(reportOneway.anova.fStat)}, p=${fmtNum(reportOneway.anova.pValue)}`;
      } else if (kind === "bivariate" && reportBivariate) {
        title = `${yLabel} by ${xLabel} — bivariate fit`;
        records = fitYByXLegRecords(kind, { bivariate: reportBivariate });
      } else if (kind === "contingency" && reportContingency) {
        title = `${xLabel} x ${yLabel} — contingency`;
        records = fitYByXLegRecords(kind, { contingency: reportContingency });
        caption = `chi2=${fmtNum(reportContingency.chiSquare.chi2)}, p=${fmtNum(reportContingency.chiSquare.p_value)}`;
      } else {
        setReportBusy(false);
        return;
      }

      const columns =
        byPartition.levels.length > 0 && records.length > 0 ? [...new Set(records.flatMap((r) => Object.keys(r)))] : undefined;
      const { report } = await reportEmit({ kind: "stats_table", records, title, columns, caption, source_refs: refs });
      addReportWithProvenance(title, report, active.id);
      setStatus(`emitted ${title} report`);
    } catch (e) {
      toast(`could not add to report — ${e instanceof Error ? e.message : "unknown error"}`, "danger");
    } finally {
      setReportBusy(false);
    }
  }

  // The queued report proceeds only once the resolver yields the full rows of
  // the SAME book for the SAME setup; it stops, with the reason, on anything else.
  useEffect(() => {
    if (!queuedReport) return;
    const stop = (message: string, tone?: "danger") => {
      setQueuedReport(null);
      setReportBusy(false);
      if (tone) setStatus(message, tone); else setStatus(message);
    };
    if (active?.id !== queuedReport.id) return stop("The report was skipped because the active dataset changed while loading");
    if (!inputs.ok && inputs.code === "pending") return; // still loading
    if (!inputs.ok && inputs.code === "load-failed") {
      return stop(`Could not create the report because the full dataset failed to load (${inputs.reason})`, "danger");
    }
    if (!inputs.ok) return stop(`Could not create the report: ${inputs.reason}`, "danger");
    if (!inputs.dataset || queuedReport.lineage === null || lazyLineage(inputs.dataset) !== queuedReport.lineage) {
      return stop("Could not create the report because the full dataset is unavailable; re-import the source to continue", "danger");
    }
    if (queuedReport.key !== reportKey) {
      return stop("The report was skipped because the Fit Y by X setup changed or the dataset was replaced while loading");
    }
    setQueuedReport(null);
    void toReport(true);
    // `reportKey` captures every control that changes the emitted analysis.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toReport/setStatus omitted: taken from the render that changed a dep
  }, [active, inputs, queuedReport, reportKey]);

  const resultBridge = useFitYByXResultBridge({
    active, xCol, setXCol, yCol, setYCol, byCol: byPartition.byCol, setByCol: byPartition.setByCol,
    order, setOrder, bandInterval, setBandInterval, kind, xLabel, yLabel, byLabel,
    oneway, bivariate, contingency, byLevels: byPartition.levels, byResults,
    byTotalLevels: byPartition.totalLevels, busy, byBusy,
  });

  return {
    hasData: !!active,
    inputs,
    datasetId: active?.id ?? null,
    columns,
    xCol,
    yCol,
    setXCol,
    setYCol,
    xLabel,
    yLabel,
    kind,
    order,
    setOrder,
    bandInterval,
    setBandInterval,
    busy,
    error,
    oneway,
    bivariate,
    contingency,
    reportBusy,
    toReport: () => toReport(),
    ...resultBridge,
    byOptions: byPartition.byOptions,
    byCol: byPartition.byCol,
    setByCol: byPartition.setByCol,
    byLevels: byPartition.levels,
    byTotalLevels: byPartition.totalLevels,
    byResults,
    byBusy,
  };
}

// `groupsForOneway`/`colValues` are re-exported for any lingering caller
// that imported them from this module before the J7 refactor moved the
// dispatch into runLeg.ts.
export { colValues, groupsForOneway };

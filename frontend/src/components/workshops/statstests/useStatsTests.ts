// Statistical tests workshop — state hook. Holds the picked test, its column
// picks and parameters; Run builds the request from the ANALYSIS view
// (rowstate.analysisData, so exclusions/filters are honored) through
// store/pendingEdit.withResolved (a lazy Origin book loads its full data
// first), posts it, and turns the answer into one plain-language sentence plus
// tables (lib/statsTestsResults). Copy / Export CSV / → Report hand the same
// tables on. Nothing runs automatically: a test is a deliberate question.

import { useEffect, useMemo, useRef, useState } from "react";

import { reportEmit } from "../../../lib/api";
import { runStatsTest, type StatsTestId } from "../../../lib/api/statsTests";
import { copyText } from "../../../lib/clipboard";
import { csvBlob } from "../../../lib/csvCell";
import { saveBlob } from "../../../lib/download";
import { channelModelingType, isCategorical } from "../../../lib/modeling";
import { ROW_POLICY, resolveAnalysisInputs, type AnalysisInputs } from "../../../lib/analysisInputs";
import { resolvedSubsetKey, withSubsetRefusal } from "../../../lib/analysisSubset";
import { recordRowRange, type RecordedRowRange } from "../../../lib/inputRowRange";
import {
  DEFAULT_PARAMS,
  buildTestRequest,
  testColumns,
  testDef,
  type TestDef,
  type TestParams,
  type TestSelection,
} from "../../../lib/statsTests";
import { describeResult, outputToCSV, outputToTSV, type TestOutput } from "../../../lib/statsTestsResults";
import { testRowsOf } from "../../../lib/spcSubgroupRows";
import { measurementOf, usedStatement } from "../../../lib/spcFrozenMatch";
import { settledSpc, spcForSave } from "../../../lib/statsTestsSpc";
import type { DataStruct, Dataset } from "../../../lib/types";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { withResolved } from "../../../store/pendingEdit";
import { publishStatisticalTestResult } from "../../../store/statisticalTestResults";
import { useStatsTestsStore } from "../../../store/statsTests";
import { toast } from "../../../store/toasts";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { kaplanMeierColumns } from "../../../lib/kaplanMeierReopenSeed";
import { withColumnSpecs } from "./specPrefill";
import { useGroupableActive } from "../useGroupableActive";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { withTextGroupChannels } from "../../../lib/groupableColumns";
import { kmRunOf, type KmRun } from "./useKmCurveCommit";
import { rowTRunOf, type RowTRun } from "./useRowTCommit";
import { selectionItemForTool } from "../../../store/analysisSelection";
import { SELECTED_ROWS_REFUSAL } from "../../../store/savedRowRange";
import { rowsColumns } from "../../../lib/statsTestsRows";
import { useSubsetInputs } from "../analysisselection/useSubsetInputs";
import { afterCommit } from "../workbench/afterCommit";
import { datasetInputsToken } from "../workbench/inputsKey";
import { useRunStamp } from "../workbench/useRunStamp";
import { defaultAlpha } from "../../../lib/locale";
import { defaultSelection, pairOnTestChange } from "../../../lib/statsTestsDefaults";
import { liveCurveRows } from "../../../store/curveRowsLive";

export interface TestColumn {
  index: number;
  label: string;
  categorical: boolean;
}

export interface StatsTestsState {
  active: Dataset | null;
  /** What the picked test analyses, under the shared input contract; null for
   *  a test that reads no data (power). */
  inputs: AnalysisInputs | null;
  columns: TestColumn[];
  /** `columns` plus the CSV text columns that can group rows: the Group by / Factor A / Factor B choices. */
  groupColumns: TestColumn[];
  testId: StatsTestId;
  def: TestDef;
  setTestId: (id: StatsTestId) => void;
  sel: TestSelection;
  setSel: (patch: Partial<TestSelection>) => void;
  toggleCol: (i: number) => void;
  params: TestParams;
  setParams: (patch: Partial<TestParams>) => void;
  busy: boolean;
  error: string | null;
  output: TestOutput | null;
  /** The Library result this output was saved as, or null (lane RB4). */
  savedId: string | null;
  /** Why this output has no saved result (the save itself failed), or null. */
  saveError: string | null;
  /** The test that produced `output` (the picker may have moved since). */
  ranTest: StatsTestId;
  /** The shown output ran on source rows that have since changed (Copy / Export / Report are withheld). */
  stale: boolean;
  /** The Kaplan-Meier answer on screen (null for any other test or once settings change). */
  km: KmRun | null;
  /** The row-wise t-test answer on screen (null for any other test or once settings change). */
  rowRun: RowTRun | null;
  run: () => Promise<void>;
  copy: () => Promise<void>;
  exportCsv: () => void;
  toReport: () => Promise<void>;
}

/** What a subset leaves the tests: at least the two rows any test reads (a test that needs more says so itself). */
const SUBSET_RULE = { noun: "test range", min: 2 } as const;

export function useStatsTests(): StatsTestsState {
  const active = useActiveDataset();
  const setStatus = useApp((s) => s.setStatus);
  const requested = useStatsTestsStore((s) => s.request);
  const consumeRequest = useStatsTestsStore((s) => s.consumeRequest);

  const columns = useMemo<TestColumn[]>(() => {
    if (!active) return [];
    const xName = String(active.data.metadata?.["x_column_name"] ?? "x");
    return [
      { index: -1, label: xName, categorical: false },
      ...active.data.labels.map((lab, i) => ({
        index: i,
        label: lab,
        categorical: isCategorical(channelModelingType(active, i)),
      })),
    ];
  }, [active]);

  // The "Group by" and factor pickers also offer the sheet's CSV text columns (see useGroupableActive).
  const grouped = useGroupableActive();
  const groupColumns = useMemo<TestColumn[]>(() => {
    if (!grouped || !active || grouped === active) return columns;
    return [...columns, ...grouped.data.labels.slice(active.data.labels.length)
      .map((label, k) => ({ index: active.data.labels.length + k, label, categorical: true }))];
  }, [grouped, active, columns]);

  const [testId, setTestIdRaw] = useState<StatsTestId>("anderson");
  const [sel, setSelRaw] = useState<TestSelection>(() => defaultSelection(columns, "anderson"));
  const [params, setParamsRaw] = useState<TestParams>(() => ({ ...DEFAULT_PARAMS, alpha: defaultAlpha() }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<TestOutput | null>(null);
  // The Library result THIS output was saved as (every Run saves; a repeat of
  // the same question on the same data returns the existing one). Cleared with
  // the output, so the book never pairs an output with another run's result.
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [km, setKm] = useState<KmRun | null>(null);
  const [rowRun, setRowRun] = useState<RowTRun | null>(null);
  const [ranTest, setRanTest] = useState<StatsTestId>("anderson");
  const seq = useRef(0);
  // Lane WB6: a settings change still drops the output (invalidate); a change to
  // the SOURCE rows / data after the run marks it out of date instead.
  // The shared input contract (lib/analysisInputs): the active worksheet's
  // analysis view over the columns the picked test reads, narrowed by this tool's own
  // subset range. Run resolves the same contract against the FULLY LOADED worksheet,
  // so a lazy Origin preview is never tested and a refusal is the error shown.
  const inputs = useSubsetInputs("stats-tests", SUBSET_RULE, {
    yKeys: testColumns(testId, sel, params), load: testDef(testId).input !== "none", textGroups: true,
  });
  // A change of the subset after a run marks the output out of date, like a data edit.
  const stamp = useRunStamp(testDef(testId).input === "none" ? "" : `${datasetInputsToken(active)}|${resolvedSubsetKey(inputs)}`);
  const stale = output !== null && stamp.stale;

  const invalidate = () => {
    seq.current++;
    stamp.record(null);
    setBusy(false);
    setOutput(null);
    setSavedId(null);
    setSaveError(null);
    setKm(null);
    setRowRun(null);
    setError(null);
  };

  // Column indices from the PREVIOUS dataset would silently test the wrong
  // columns, so re-derive the picks whenever the active dataset changes.
  useEffect(() => {
    setSelRaw(defaultSelection(columns, testId));
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits columns/testId/invalidate: picks are re-derived per sheet only
  }, [active?.id]);

  // A column added/removed under a pick follows it by label (../useFollowColumnPicks).
  useFollowColumnPicks(grouped, (follow) => {
    const d = defaultSelection(columns, testId);
    const next: TestSelection = {
      ...sel,
      x: follow(sel.x) ?? d.x,
      y: follow(sel.y) ?? d.y,
      cols: sel.cols.map(follow).filter((c): c is number => c !== null),
      byCol: follow(sel.byCol) ?? d.byCol,
      byCol2: follow(sel.byCol2) ?? d.byCol2,
    };
    if (JSON.stringify(next) !== JSON.stringify(sel)) setSelRaw(next);
  });

  const { record } = stamp; // a state setter: stable
  useEffect(() => {
    if (!requested) return;
    setTestIdRaw(requested.testId);
    setSelRaw({ ...requested.selection, cols: [...requested.selection.cols] });
    setParamsRaw({ ...requested.params });
    seq.current++;
    record(null);
    setBusy(false);
    setOutput(null);
    setSavedId(null);
    setSaveError(null);
    setKm(null);
    setRowRun(null);
    setError(null);
    consumeRequest();
  }, [consumeRequest, requested, record]);

  async function run(): Promise<void> {
    const request = ++seq.current;
    const id = testId;
    const runSelection = { ...sel, cols: [...sel.cols] };
    const prefill = withColumnSpecs(id, active, runSelection, params);
    const runParams = { ...prefill.params };
    let resultSource: Dataset | null = null;
    // The rows the run read (source worksheet rows; a row range narrows them) and,
    // when a range applied, exactly that data, so the saved record names its rows.
    let ranRows: number[] | null = null;
    let ranView: DataStruct | null = null;
    let ranRange: RecordedRowRange | null = null;
    let ranPicked = false;
    if (prefill.filled.length) setStatus(`${prefill.filled.join(", ")} taken from the spec limits of "${prefill.column}"`);
    setBusy(true);
    setError(null);
    setOutput(null);
    setSavedId(null);
    setSaveError(null);
    setKm(null);
    setRowRun(null);
    stamp.record(null);
    let built;
    if (testDef(id).input === "none" || !active) {
      built = buildTestRequest(id, null, runSelection, runParams);
    } else {
      const resolved = await withResolved(useApp.getState, active.id, "the statistical test", (ds) => {
        resultSource = ds;
        // With no column picked yet the contract would refuse with its generic
        // "no response" reason, hiding the test's own, more specific pick
        // message; resolve the row view over the X column instead and let
        // buildTestRequest say what is missing.
        const picked = testColumns(id, runSelection, runParams);
        // Only a Group by / Factor pick may be a CSV text column (past the real channels): the sheet is then read with its text
        // columns appended. A response pick past them is the resolver's to refuse, never read as a text column.
        const responses = testColumns(id, { ...runSelection, byCol: Number.NaN, byCol2: Number.NaN }, runParams).filter((c) => !Number.isNaN(c));
        const textPick = picked.some((c) => c >= ds.data.labels.length) && responses.every((c) => c < ds.data.labels.length);
        const readable = textPick ? withTextGroupChannels(ds) : ds;
        if (textPick && picked.some((c) => c >= readable.data.labels.length)) {
          return { ok: false as const, error: "A picked group column is no longer on this worksheet; pick the column again." };
        }
        // The tool's OWN subset, read now (never the shared slot's owner): the same predicate the panel's line uses.
        const mine = selectionItemForTool("stats-tests", ds.id);
        const input = withSubsetRefusal(resolveAnalysisInputs({
          datasets: [readable], activeId: readable.id, noX: true, yKeys: picked.length > 0 ? picked : [-1], policy: ROW_POLICY.analysisSubset,
          rowRange: mine?.rowRange ?? null, rowIds: mine?.rowIds ?? null, curveRows: liveCurveRows(),
        }), mine, SUBSET_RULE);
        if (input.ok) {
          ranRows = input.rowIds;
          ranView = input.rowRange || input.rowsNarrowed ? input.data : null;
          ranRange = input.rowRange ? recordRowRange(input.rowRange, input.totalRows) : null;
          ranPicked = input.rowsNarrowed;
        }
        return input.ok ? buildTestRequest(id, input.data, runSelection, runParams, testRowsOf(input)) : { ok: false as const, error: input.reason };
      });
      if (request !== seq.current) return;
      // A lazy book's arrival moves the source key: let it commit, then take the key.
      if (active.pending) await afterCommit();
      if (request !== seq.current) return;
      built = resolved.ok ? resolved.value : { ok: false as const, error: resolved.error };
    }
    if (!built.ok) {
      setBusy(false);
      setError(built.error);
      return;
    }
    try {
      const launchKey = stamp.launchKey();
      const result = await runStatsTest(built.request);
      if (request !== seq.current) return;
      const sourceRows = ranRows;
      const ranSheet = resultSource as Dataset | null;
      const ranSpc = ranSheet ? { ...runParams.spc, baseline: usedStatement(runParams.spc.baseline, measurementOf(ranSheet.data, runSelection.x, ranSheet.id)) } : runParams.spc;
      const described = describeResult(result, built.labels, runParams.alpha, sourceRows, built.groups, built.trace);
      stamp.record(launchKey);
      setOutput(described);
      setRanTest(id);
      // Last used is written by a successful run, never by Apply (preset contract P4): what the user set, not the spec-limit prefill.
      void import("./presetAdapter").then((m) => m.recordStatsTestsRun(id, { ...params, spc: settledSpc(id, params.spc) })).catch(() => undefined);
      if (result.id === "kaplan-meier" && resultSource) {
        setKm(kmRunOf(
          result.data, resultSource, built.labels, runSelection.x, { testId: id, selection: runSelection, survivalGroups: runParams.survivalGroups },
          kaplanMeierColumns(runSelection, runParams),
        ));
      }
      if (result.id === "row-t-tests" && resultSource && built.rowX) {
        const { rowt } = runParams;
        setRowRun(rowTRunOf(
          result.data, resultSource, built.rowX, sourceRows,
          { testId: id, design: rowt.design, variance: rowt.variance, mu: rowt.mu, adjust: rowt.adjust, alpha: runParams.alpha, alternative: runParams.alternative, groupA: runSelection.cols, groupB: rowt.groupB },
          rowsColumns(id, runSelection, rowt),
        ));
      }
      // A save failure must not read as "deleted or undone": the output stays
      // (the test did run) and the book says it could not be saved.
      try {
        // Selected rows are not a window a result can record: the test ran, but it is not saved as if it read every row.
        if (ranPicked) setSaveError(SELECTED_ROWS_REFUSAL);
        else setSavedId(publishStatisticalTestResult(resultSource, id, runSelection, { ...runParams, spc: spcForSave(id, ranSpc, built.trace) }, built.labels, described, ranView, ranRange));
      } catch (e) {
        setSaveError(`This run could not be saved to the Library (${e instanceof Error ? e.message : "unknown error"}); run the test again.`);
      }
    } catch (e) {
      if (request !== seq.current) return;
      setError(e instanceof Error ? e.message : "the test failed");
    } finally {
      if (request === seq.current) setBusy(false);
    }
  }

  const fileStem = `${ranTest}${active ? `_${active.name}` : ""}`.replace(/[^\w.-]+/g, "_");

  async function copy(): Promise<void> {
    if (!output || stale) return;
    const ok = await copyText(outputToTSV(output));
    setStatus(ok ? `copied ${testDef(ranTest).label} results to clipboard` : "clipboard unavailable");
  }

  function exportCsv(): void {
    if (!output || stale) return;
    saveBlob(csvBlob(outputToCSV(output)), `${fileStem}.csv`);
  }

  async function toReport(): Promise<void> {
    if (!output || stale) return;
    const [main] = output.tables;
    const title = `${testDef(ranTest).label}${active ? ` — ${active.name}` : ""}`;
    setBusy(true);
    try {
      const { report } = await reportEmit({
        kind: "stats_table",
        records: main.rows.map((row) => Object.fromEntries(main.columns.map((c, i) => [c || "row", row[i]]))),
        columns: main.columns.map((c) => c || "row"),
        title,
        caption: output.sentence,
        source_refs: active ? [{ kind: "dataset", id: active.id, name: active.name }] : [],
      });
      addReportWithProvenance(title, report, active?.id ?? null);
    } catch (e) {
      toast(`could not add to report — ${e instanceof Error ? e.message : "unknown error"}`, "danger");
    } finally {
      setBusy(false);
    }
  }

  return {
    active,
    inputs: testDef(testId).input === "none" ? null : inputs,
    columns,
    groupColumns,
    testId,
    def: testDef(testId),
    setTestId: (id) => {
      const pair = pairOnTestChange(columns, testId, id);
      if (pair) setSelRaw((s) => ({ ...s, ...pair }));
      setTestIdRaw(id);
      invalidate();
    },
    sel,
    setSel: (patch) => {
      setSelRaw((s) => ({ ...s, ...patch }));
      invalidate();
    },
    toggleCol: (i) => {
      setSelRaw((s) => ({ ...s, cols: s.cols.includes(i) ? s.cols.filter((c) => c !== i) : [...s.cols, i] }));
      invalidate();
    },
    params,
    setParams: (patch) => {
      setParamsRaw((p) => ({ ...p, ...patch }));
      invalidate();
    },
    busy,
    error,
    output,
    savedId,
    saveError,
    ranTest,
    stale,
    km,
    rowRun,
    run,
    copy,
    exportCsv,
    toReport,
  };
}

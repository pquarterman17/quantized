// Curve measurements (intersection of two curves, level crossings, rise / fall
// time) — state hook. Reads curve A (and, for an intersection, curve B, from
// the same or another worksheet) through the shared analysis-view contract,
// runs the measurement on raw data (/api/curve-measure, calc.curve_measure) and
// holds the result under a key of every input, so a changed pick, setting or
// row withholds it instead of showing it stale. "Add as dataset" goes through
// the shared result lifecycle (one undo step, no duplicates, stale on change).

import { useEffect, useMemo, useRef, useState } from "react";

import { ROW_POLICY, type AnalysisInputs } from "../../../lib/analysisInputs";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { useLatestRef } from "../../../lib/previewKey";
import type { Dataset } from "../../../lib/types";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { afterCommit } from "../workbench/afterCommit";
import { useAnalysisInputs } from "../analysisselection/useAnalysisInputs";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { seedChoice, seedNumber, useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";
import { useStateLevelUpgrade } from "./useStateLevelUpgrade";
import { useLatestRun } from "../workbench/useLatestRun";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { fitRangeRecord } from "../../../lib/analysisRangeRule";
import { recordedRange } from "../../../lib/analysisRangeReplay";
import { selectionItemForTool } from "../../../store/analysisSelection";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";
import { useRestoredRange } from "../analysisselection/useRestoredRange";
import { pickColumns, pickLabel, pickUnit, validPick, type PickColumn } from "../analysisextras/columnPicks";
import { hasMeasureSubset, measureColumns, measureRangeKey, measureWords, secondCurveSubset } from "./curveMeasureRange";
import { curveUnitNote, measureDigest, measureOutput, measureRows } from "./curveMeasureOutput";
import { DEFAULT_SETTINGS, runMeasure, type MeasureMode, type MeasureResult, type MeasureSettings } from "./curveMeasureRun";

export const CURVE_MEASURE_PRODUCER = { id: "curve-measure", label: "Crossings and rise time", version: 1 } as const;
const MODES: readonly MeasureMode[] = ["intersect", "level", "step"];
const DIRECTIONS = ["both", "rising", "falling"] as const;
const EDGES = ["auto", "rise", "fall"] as const;
const PLATEAU_METHODS = ["state", "band"] as const;

export interface CurveMeasureState {
  hasData: boolean;
  /** The worksheet measured: what the range section is mounted over. */
  active: Dataset | null;
  inputs: AnalysisInputs;
  settings: MeasureSettings;
  set: <K extends keyof MeasureSettings>(key: K, value: MeasureSettings[K]) => void;
  columns: PickColumn[];
  xCol: number;
  yCol: number;
  setXCol: (i: number) => void;
  setYCol: (i: number) => void;
  /** Curve B (intersection only): its worksheet ("" = the active one) and columns. */
  bId: string;
  setBId: (id: string) => void;
  bDatasets: Dataset[];
  bColumns: PickColumn[];
  bX: number;
  bY: number;
  setBX: (i: number) => void;
  setBY: (i: number) => void;
  xUnit: string;
  yUnit: string;
  xLabel: string;
  yLabel: string;
  /** Why curve B's numbers are not on curve A's scale (different units), else null. */
  unitNote: string | null;
  busy: boolean;
  error: string | null;
  result: MeasureResult | null;
  run: () => Promise<void>;
  add: () => void;
  /** A step saved with the band estimate: measure it again with state levels and replace the saved output (one undo step). */
  remeasure: () => void;
  addDisabledReason: string | null;
  replacing: string | null;
}

const defaultB = (cols: PickColumn[]): [number, number] => [-1, cols.some((c) => c.index === 1) ? 1 : 0];
const fingerprintOf = (d: Dataset | null | undefined): string => (d && !d.pending ? analysisDataFingerprint(d) : "pending");

export function useCurveMeasure(): CurveMeasureState {
  const active = useActiveDataset();
  const datasets = useApp((s) => s.datasets);
  const resolveDataset = useApp((s) => s.resolveDataset);
  const columns = useMemo(() => pickColumns(active), [active]);

  // "Open in Curve measurements": start from the recorded choices; the reset
  // effect leaves them alone until the dataset changes.
  const seed = useReopenSeed(CURVE_MEASURE_PRODUCER.id, active?.id);
  const rec = seed?.settings;
  // A recorded field is a string, or the number the envelope stored for a numeric entry ("9" is saved as 9).
  const text = (v: unknown, fallback: string): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : fallback);
  const holdSeed = useSeedHold(!!seed, [active?.id]);
  const [settings, setSettings] = useState<MeasureSettings>(() => ({
    mode: seedChoice(rec?.mode, MODES, DEFAULT_SETTINGS.mode),
    level: text(rec?.level, ""),
    hysteresis: text(rec?.hysteresis, ""),
    direction: seedChoice(rec?.direction, DIRECTIONS, "both"),
    lowPct: text(rec?.lowPct, DEFAULT_SETTINGS.lowPct),
    highPct: text(rec?.highPct, DEFAULT_SETTINGS.highPct),
    edge: seedChoice(rec?.edge, EDGES, "auto"),
    lowLevel: text(rec?.lowLevel, ""),
    highLevel: text(rec?.highLevel, ""),
    // A saved step records its method; one saved before state levels has none and was measured with the band estimate.
    plateauMethod: rec ? seedChoice(rec.plateauMethod, PLATEAU_METHODS, "band") : "state",
  }));
  const [picks, setPicks] = useState<[number, number]>(() => (rec ? [seedNumber(rec.xCol, -1), seedNumber(rec.yCol, 0)] : [-1, 0]));
  // Curve B is a worksheet id only when it was a different worksheet (the second recorded source).
  const [bId, setBId] = useState<string>(() => (rec && rec.bOther === true ? (seed?.sourceIds[1] ?? "") : ""));
  const [bPicks, setBPicks] = useState<[number, number]>(() => (rec ? [seedNumber(rec.bX, -1), seedNumber(rec.bY, 0)] : [-1, 0]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stored, setStored] = useState<{ key: string; res: MeasureResult } | null>(null);

  const bData = bId === "" ? active : (datasets.find((d) => d.id === bId) ?? null);
  const bColumns = useMemo(() => pickColumns(bData), [bData]);
  const xCol = validPick(columns, picks[0], -1);
  const yCol = validPick(columns, picks[1], 0);
  const bX = validPick(bColumns, bPicks[0], -1);
  const bY = validPick(bColumns, bPicks[1], 0);
  // The range is this tool's own (its slot in the shared analysis selection), not another tool's.
  const slot = useToolAnalysisSelection("curve-measure");
  const item = slot?.items.find((entry) => entry.datasetId === active?.id) ?? null;
  const inputs = useAnalysisInputs({ selection: item, xKey: xCol, yKeys: [yCol], policy: item ? ROW_POLICY.selection : ROW_POLICY.analysisView });
  const rangeKey = measureRangeKey(item);
  // Open in Curve measurements: the recorded range; one that no longer fits refuses the run.
  const replayBlock = useRestoredRange("curve-measure", active, item, recordedRange(rec?.fitRange), xCol < 0 ? null : xCol, measureWords(settings.mode), rangeKey);
  // "Whole data" releases a refused reopen: the refusal line it left in `error` goes with it, not at the next run.
  const lastBlock = useRef<string | null>(null);
  useEffect(() => {
    const released = !replayBlock ? lastBlock.current : null; // read now: the updater below runs after the ref moves on
    if (released) setError((e) => (e === released ? null : e));
    lastBlock.current = replayBlock;
  }, [replayBlock]);
  const fpA = useMemo(() => fingerprintOf(active), [active]);
  const fpB = useMemo(() => fingerprintOf(bData), [bData]);
  const s = settings;
  const intersect = s.mode === "intersect";
  const modeKey = s.mode === "intersect" ? [bData?.id ?? null, fpB, bX, bY]
    : s.mode === "level" ? [s.level, s.hysteresis, s.direction]
    : [s.lowPct, s.highPct, s.edge, s.lowLevel, s.highLevel, s.plateauMethod];
  // Every input the result depends on (rows of both curves, picks, the mode's settings).
  // (The range is part of the key: a result computed on other rows is not this one.)
  const key = JSON.stringify([active?.id, fpA, rangeKey, s.mode, xCol, yCol, ...modeKey]);
  const liveKey = useLatestRef(key);
  const result = stored && stored.key === key ? stored.res : null;
  const hasData = !!active && columns.length >= 2;

  // A new dataset resets the picks.
  useEffect(() => {
    if (holdSeed()) return; // a reopen's recorded choices, not the defaults
    setPicks([-1, 0]);
    setBId("");
    setBPicks(defaultB(columns));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- holdSeed/columns omitted: only a worksheet switch resets the picks
  }, [active?.id]);
  // A removed second worksheet falls back to the active one.
  useEffect(() => {
    if (bId !== "" && !datasets.some((d) => d.id === bId)) setBId("");
  }, [bId, datasets]);
  useFollowColumnPicks(active, (follow) => setPicks((p) => [follow(p[0]) ?? -1, follow(p[1]) ?? 0]));

  const beginRun = useLatestRun(active?.id);
  async function run(): Promise<void> {
    if (!active) return;
    const clickKey = key;
    const current = beginRun();
    setBusy(true);
    setError(null);
    try {
      if (intersect && !bData) throw new Error("The second curve's worksheet is no longer available.");
      let launchKey = clickKey;
      if (active.pending || (intersect && bData?.pending)) {
        // A lazy book's arrival moves the fingerprint in the key: install it, let that commit land, re-read the key.
        await resolveDataset(active.id);
        if (intersect && bData && bData.id !== active.id) await resolveDataset(bData.id);
        await afterCommit();
        launchKey = liveKey.current;
      }
      if (replayBlock) throw new Error(replayBlock);
      const own = await resolveDataset(active.id);
      if (!own) throw new Error("The worksheet is no longer available (it was removed or replaced while its full data loaded); nothing was run.");
      const subset = selectionItemForTool("curve-measure", own.id) ?? null; // now, after the async load
      const a = measureColumns(own, [xCol, yCol], subset, s.mode);
      const second = intersect && bData ? (bData.id === own.id ? own : await resolveDataset(bData.id)) : null;
      if (intersect && bData && !second) throw new Error("The second curve's worksheet is no longer available.");
      const b = second ? measureColumns(second, [bX, bY], secondCurveSubset(subset, second.id === own.id, bX === xCol), s.mode) : null;
      const res = await runMeasure(settings, { x: a.columns[0]!, y: a.columns[1]! }, b && { x: b.columns[0]!, y: b.columns[1]! });
      setStored({ key: launchKey, res });
    } catch (e) {
      if (!current()) return;
      setStored(null);
      setError(e instanceof Error ? e.message : "measurement failed");
    } finally {
      setBusy(false);
    }
  }

  const labels = {
    xLabel: pickLabel(columns, xCol),
    xUnit: active ? pickUnit(active.data, xCol) : "",
    yLabel: pickLabel(columns, yCol),
    yUnit: active ? pickUnit(active.data, yCol) : "",
  };
  const unitNote = intersect && active && bData
    ? curveUnitNote([labels.xUnit, labels.yUnit], [pickUnit(bData.data, bX), pickUnit(bData.data, bY)])
    : null;
  const other = intersect && bData && active && bData.id !== active.id ? bData : null;
  const commit = useAnalysisCommit(result && active ? {
    producer: CURVE_MEASURE_PRODUCER,
    sourceId: active.id,
    computedOn: fpA,
    alsoFrom: other ? [{ id: other.id, computedOn: fpB }] : undefined,
    xKey: xCol < 0 ? null : xCol, // -1 is the time axis (C9)
    settings: {
      ...s, xCol, yCol, bOther: !!other, bX: intersect ? bX : -1, bY: intersect ? bY : -1, ...measureDigest(result),
      ...(hasMeasureSubset(item) ? { fitRange: fitRangeRecord(item) } : {}),
    },
    status: `added the ${s.mode === "intersect" ? "intersections" : s.mode === "level" ? "level crossings" : "step times"}`,
    output: (source) => {
      const out = measureOutput(result, labels);
      return { name: `${source.name} (${out.suffix})`, data: out.data };
    },
  } : null);

  const add = (): void => { if (!commit.disabledReason) commit.commit(); };
  const upgrade = useStateLevelUpgrade({ method: s.plateauMethod, setMethod: (m) => setSettings((p) => ({ ...p, plateauMethod: m })), run, add, hasResult: !!result, busy, error });

  return {
    hasData, active, inputs, settings, columns, xCol, yCol,
    set: (k, v) => setSettings((p) => ({ ...p, [k]: v })),
    setXCol: (i) => setPicks((p) => [i, p[1]]),
    setYCol: (i) => setPicks((p) => [p[0], i]),
    bId,
    setBId: (id) => {
      setBId(id);
      setBPicks(defaultB(pickColumns(id === "" ? active : (datasets.find((d) => d.id === id) ?? null))));
    },
    bDatasets: datasets, bColumns, bX, bY,
    setBX: (i) => setBPicks((p) => [i, p[1]]),
    setBY: (i) => setBPicks((p) => [p[0], i]),
    ...labels, unitNote, busy, error: error ?? replayBlock, result, run,
    add,
    remeasure: upgrade.start,
    addDisabledReason: result && measureRows(result) === 0 ? "There is nothing to add: no positions were found." : commit.disabledReason,
    replacing: commit.replacing,
  };
}

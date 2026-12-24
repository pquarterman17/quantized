// FFT film-thickness section — state hook. Film thickness from Laue-fringe
// periodicity in a 2-theta/intensity XRD scan via
// /api/reductions/fft-thickness -> calc.reductions_fft.fft_thickness (golden
// vs MATLAB). Reads the active dataset's x/y through lib/rowstate.analysisData
// (the #50/#53 row-state chokepoint) so excluded/filtered rows never bias the
// FFT; the backend does the 2theta-range subsetting itself (two_theta_min/max
// are optional pass-throughs, not sliced client-side). "→ Library" writes the
// FFT magnitude spectrum as a new dataset — the same addDataset-derived-result
// pattern baseline's subtract() and datasetmath's compute() use.

import { useEffect, useMemo, useRef, useState } from "react";

import type { WindowReportSource } from "../../../store/windowReportSend";
import { fftThicknessReportSource } from "./fftThicknessReport";
import { fftThickness } from "../../../lib/api/reductions";
import type { FftThicknessResult } from "../../../lib/reductionTypes";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { Dataset } from "../../../lib/types";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { fftThicknessSeed, recordedPickExtra } from "../../../lib/reductionsReopenSeed";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";
import { useLatestRef } from "../../../lib/previewKey";
import { afterCommit } from "../workbench/afterCommit";
import { datasetInputsToken } from "../workbench/inputsKey";
import { useRunStamp } from "../workbench/useRunStamp";
import { type FftThicknessSettings, fftThicknessBody, gapProblem, ownScan } from "./reductionRequests";
import { type FftXAxis, fftXAxisOf } from "./xAxisKind";
import { defaultReductionColumn, reductionColumns, type ReductionColumn } from "./reductionColumns";
import { thicknessSpectrumData } from "./thicknessSpectrumData";

// Version 3: the x axis is read by name (2θ or Q) and recorded; a peak outside the resolvable range is skipped.
const FFT_THICKNESS_PRODUCER = { id: "fft-thickness", label: "FFT thickness", version: 3 } as const;

export interface FftThicknessState {
  active: Dataset | null;
  columns: ReductionColumn[];
  col: number;
  setCol: (i: number) => void;
  wavelength: number;
  setWavelength: (v: number) => void;
  /** What the x axis is for this run: the user's pick, else what the file says; null when neither (the run is refused with `axisProblem`). */
  xAxis: FftXAxis | null;
  /** The user's own declaration of the x axis; null = go by the file. */
  xAxisChoice: FftXAxis | null;
  /** EVERY setting of a run, built once here: the request, the batch, the recorded inputs and the preset all read this object. */
  settings: FftThicknessSettings;
  /** `settings` plus the axis the range fields were typed in (derived, not a setting): what the batch runs with. */
  batchSettings: FftThicknessSettings;
  setXAxisChoice: (a: FftXAxis | null) => void;
  /** Why the x axis cannot be used, or null. */
  axisProblem: string | null;
  /** null = auto (full range); passed through to the backend un-sliced. */
  twoThetaMin: number | null;
  twoThetaMax: number | null;
  setTwoThetaMin: (v: number | null) => void;
  setTwoThetaMax: (v: number | null) => void;
  windowFn: string;
  setWindowFn: (w: string) => void;
  maxThicknessNm: number;
  setMaxThicknessNm: (v: number) => void;
  result: FftThicknessResult | null;
  /** The shown result was computed under settings or rows that have since changed. */
  stale: boolean;
  busy: boolean;
  error: string | null;
  compute: () => Promise<void>;
  toLibrary: () => void;
  /** Why "→ Library" is disabled (already added, or nothing to add). */
  addDisabledReason: string | null;
  clear: () => void;
  /** What "Add to report" sends; null until a current result is shown. */
  reportSource: (() => WindowReportSource) | null;
  /** The section started from a reopened result (the preset bar then says so). */
  fromResult: boolean;
}

export function useFftThickness(): FftThicknessState {
  const active = useActiveDataset();

  const columns = reductionColumns(active);

  // "Open in Film thickness" (OPEN_ITEMS row 12): start from the recorded settings
  // (the opener checked the recorded column is still in place); the per-dataset
  // reset below leaves them alone until the dataset changes. `once`: the section
  // unmounts when another method is picked.
  const reopened = useReopenSeed(FFT_THICKNESS_PRODUCER.id, active?.id, true);
  const seed = fftThicknessSeed(reopened?.settings);
  const holdSeed = useSeedHold(!!seed, [active?.id]);
  const [col, setCol] = useState(seed?.col ?? defaultReductionColumn(columns)?.index ?? 0);
  const [wavelength, setWavelength] = useState(seed?.wavelength ?? 1.5406);
  const [twoThetaMin, setTwoThetaMin] = useState<number | null>(seed ? seed.twoThetaMin : null);
  const [twoThetaMax, setTwoThetaMax] = useState<number | null>(seed ? seed.twoThetaMax : null);
  const [xAxisChoice, setXAxisChoice] = useState<FftXAxis | null>(seed?.xAxis ?? null);
  const [windowFn, setWindowFn] = useState<string>(seed?.windowFn ?? "hann");
  const [maxThicknessNm, setMaxThicknessNm] = useState(seed?.maxThicknessNm ?? 200);
  // The run as computed: the source and its analysis-view fingerprint, and the
  // inputs, so the commit is keyed by value (one undo step, no duplicate,
  // stale when the source changes: store/analysisOutputCommit.ts).
  const [computed, setComputed] = useState<{
    res: FftThicknessResult; sourceId: string; sourceName: string; computedOn: string; inputs: Record<string, unknown>;
    pick: Record<string, unknown>;
  } | null>(null);
  const result = computed?.res ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lane WB6: the result is stamped with the key its run LAUNCHED with; any
  // setting or source-row change afterwards marks it out of date.
  const axisRead = active ? fftXAxisOf(active.data, xAxisChoice) : null;
  const xAxis = axisRead && "kind" in axisRead ? axisRead.kind : null;
  const axisProblem = axisRead && "problem" in axisRead ? axisRead.problem : null;
  const settings = useMemo<FftThicknessSettings>(
    () => ({ wavelength, twoThetaMin, twoThetaMax, windowFn, maxThicknessNm, xAxis: xAxisChoice }),
    [wavelength, twoThetaMin, twoThetaMax, windowFn, maxThicknessNm, xAxisChoice],
  );
  const batchSettings = useMemo<FftThicknessSettings>(() => ({ ...settings, rangeAxis: xAxis }), [settings, xAxis]);
  const runKey = JSON.stringify([datasetInputsToken(active), col, settings, xAxis]);
  const stamp = useRunStamp(runKey);
  const stale = computed !== null && stamp.stale;
  const settingsKey = JSON.stringify([col, settings, xAxis]);
  const settingsRef = useLatestRef(settingsKey);
  // Bumped on a dataset switch, Clear and every run: an answer for a run the
  // user has left is dropped.
  const seq = useRef(0);

  // A new active dataset invalidates the current result and resets the picker.
  useEffect(() => {
    if (holdSeed()) return; // a reopen's recorded settings, not the defaults
    seq.current += 1;
    stamp.record(null);
    setBusy(false);
    setComputed(null);
    setError(null);
    setCol(defaultReductionColumn(columns)?.index ?? 0);
    setXAxisChoice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits columns/holdSeed/stamp: reset per dataset id only; re-running would wipe the picks
  }, [active?.id]);

  useFollowColumnPicks(active, (follow) => {
    const next = follow(col);
    if (next !== col) setCol(next ?? defaultReductionColumn(columns)?.index ?? 0);
  });

  async function compute(): Promise<void> {
    if (!active) return;
    const id = ++seq.current;
    const clickSettings = settingsKey;
    const clickKey = runKey;
    setBusy(true);
    setError(null);
    try {
      // #38 deferred edge: never FFT against the small preview — resolve the
      // active dataset's full data first. A lazy book's arrival moves the run
      // key, so let that commit land before taking the key this run is asked with.
      // The key this run LAUNCHES with is the click's own render key: the refs below catch
      // up in a passive effect, and a row or fingerprint change during the awaits must
      // leave the result stamped with the rows the click was made on (so it lands stale),
      // never current. Only a lazy book's arrival legitimately moves the key.
      const ds = await useApp.getState().resolveDataset(active.id);
      if (!ds) throw new Error("The worksheet is no longer available (removed or replaced while its full data loaded); nothing was computed.");
      if (active.pending) await afterCommit();
      if (id !== seq.current) return;
      // The user changed a setting while the book loaded: this request carries the
      // old ones, so abandon it rather than stamp it with the new key.
      if (settingsRef.current !== clickSettings) return;
      const launchKey = active.pending ? stamp.launchKey() : clickKey;
      const d = ownScan(measuredAnalysisData(ds) ?? ds.data, col);
      const gap = gapProblem(d, col);
      if (gap) throw new Error(gap);
      const res = await fftThickness(fftThicknessBody(d, col, settings));
      if (id !== seq.current) return;
      stamp.record(launchKey);
      setComputed({
        res, sourceId: ds.id, sourceName: ds.name, computedOn: analysisDataFingerprint(ds),
        inputs: { col, ...settings, xAxisUsed: xAxis },
        pick: recordedPickExtra(ds.data.labels, [col]),
      });
      void import("./fftThicknessPresetAdapter")
        .then((m) => m.recordFftThicknessRun(m.presetFromPanel({ columns, col, settings })))
        .catch(() => undefined);
    } catch (e) {
      if (id !== seq.current) return;
      setError(e instanceof Error ? e.message : "FFT thickness failed");
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }

  const commit = useAnalysisCommit(computed && !stale ? {
    producer: FFT_THICKNESS_PRODUCER,
    sourceId: computed.sourceId,
    computedOn: computed.computedOn,
    xKey: null, // two_theta is the worksheet's own X (fftThicknessBody reads d.time)
    settings: { ...computed.inputs, thicknessNm: computed.res.thickness_nm, n: computed.res.thickness_axis.length },
    reopenExtra: computed.pick, // the column by position and name, so a reopen proves it is still there
    quiet: true, // the window keeps its own spectrum: a flip to the new sheet showed "x axis is x" and hid the result
    status: `added FFT-thickness spectrum (${computed.res.thickness_nm.toFixed(2)} nm)`,
    output: () => {
      const data = thicknessSpectrumData(computed.res.thickness_axis, computed.res.fft_magnitude, { reduction: "fft-thickness", thickness_nm: computed.res.thickness_nm });
      return { name: `${computed.sourceName} (FFT thickness)`, data };
    },
  } : null);

  function toLibrary(): void {
    if (stale || commit.disabledReason) return;
    commit.commit();
  }

  function clear(): void {
    seq.current += 1;
    stamp.record(null);
    setBusy(false);
    setComputed(null);
    setError(null);
  }

  return {
    active,
    columns,
    col,
    setCol,
    wavelength,
    setWavelength,
    xAxis,
    xAxisChoice,
    setXAxisChoice,
    settings,
    batchSettings,
    axisProblem,
    twoThetaMin,
    twoThetaMax,
    setTwoThetaMin,
    setTwoThetaMax,
    windowFn,
    setWindowFn,
    maxThicknessNm,
    setMaxThicknessNm,
    result,
    stale,
    busy,
    error,
    compute,
    toLibrary,
    addDisabledReason: stale ? "Out of date: the settings or rows changed since this result. Compute again." : commit.disabledReason,
    clear,
    reportSource: computed && !stale ? () => fftThicknessReportSource({
      result: computed.res, sourceId: computed.sourceId, sourceName: computed.sourceName,
      channel: columns.find((c) => c.index === col)?.label ?? "intensity", xAxis, settings,
    }) : null,
    fromResult: !!seed,
  };
}

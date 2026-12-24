// Reflectivity FFT section — state hook. Film thickness(es) from Kiessig-
// fringe periodicity in an XRR/NR scan, plus MATLAB's superlattice harmonic
// analysis, via /api/reductions/reflectivity-fft ->
// calc.reductions_fft.reflectivity_fft (golden vs MATLAB). Reads the active
// dataset's x/y through lib/rowstate.analysisData (#50/#53); x is 2-theta in
// degrees for XRR (needs `wavelength`) or Q in 1/Angstrom for NR
// (`isNeutron`). "→ Library" writes the FFT magnitude spectrum as a new
// dataset, mirroring useFftThickness / baseline's subtract().

import { useEffect, useMemo, useRef, useState } from "react";

import { reflectivityFft } from "../../../lib/api/reductions";
import type { ReflectivityFftResult } from "../../../lib/reductionTypes";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import type { Dataset } from "../../../lib/types";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { recordedPickExtra, reflectivityFftSeed } from "../../../lib/reductionsReopenSeed";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";
import { useLatestRef } from "../../../lib/previewKey";
import { afterCommit } from "../workbench/afterCommit";
import { datasetInputsToken } from "../workbench/inputsKey";
import { useRunStamp } from "../workbench/useRunStamp";
import { type ReflFftPreprocess, type ReflectivityFftSettings, criticalQProblem, gapProblem, ownScan, reflectivityFftBody, xIsQ } from "./reductionRequests";
import { defaultReductionColumn, reductionColumns, type ReductionColumn } from "./reductionColumns";
import { thicknessSpectrumData } from "./thicknessSpectrumData";

export type { ReflFftPreprocess };

// Version 3: R <= 0 points left out of the log modes, the refraction correction (recorded), limits, superlattice evidence.
const REFL_FFT_PRODUCER = { id: "reflectivity-fft", label: "Reflectivity FFT", version: 3 } as const;

export interface ReflectivityFftState {
  active: Dataset | null;
  columns: ReductionColumn[];
  col: number;
  setCol: (i: number) => void;
  isNeutron: boolean;
  setIsNeutron: (v: boolean) => void;
  wavelength: number;
  setWavelength: (v: number) => void;
  xMin: number | null;
  xMax: number | null;
  setXMin: (v: number | null) => void;
  setXMax: (v: number | null) => void;
  windowFn: string;
  setWindowFn: (w: string) => void;
  preprocess: ReflFftPreprocess;
  setPreprocess: (p: ReflFftPreprocess) => void;
  maxThicknessNm: number;
  setMaxThicknessNm: (v: number) => void;
  peakProminence: number;
  setPeakProminence: (v: number) => void;
  /** EVERY setting of a run, built once here: the request, the batch, the recorded inputs and the preset all read this object. */
  settings: ReflectivityFftSettings;
  /** Set the refraction setting as a whole ("auto", "off" or a critical edge in Å⁻¹). */
  setCriticalQ: (q: "auto" | "off" | number) => void;
  /** Refraction correction: estimate the critical edge from the data, give it, or turn it off. */
  qcMode: "auto" | "set" | "off";
  setQcMode: (m: "auto" | "set" | "off") => void;
  /** The critical edge typed when `qcMode` is "set" (Å⁻¹). */
  qcText: string;
  setQcText: (t: string) => void;
  result: ReflectivityFftResult | null;
  /** The shown result was computed under settings or rows that have since changed. */
  stale: boolean;
  busy: boolean;
  error: string | null;
  compute: () => Promise<void>;
  toLibrary: () => void;
  /** Why "→ Library" is unavailable (out of date, or already added); null when it is enabled. */
  addDisabledReason: string | null;
  clear: () => void;
  /** The section started from a reopened result (the preset bar then says so). */
  fromResult: boolean;
}

export function useReflectivityFft(): ReflectivityFftState {
  const active = useActiveDataset();

  const columns = reductionColumns(active);

  // "Open in Reflectivity FFT" (OPEN_ITEMS row 12): see useFftThickness.
  const reopened = useReopenSeed(REFL_FFT_PRODUCER.id, active?.id, true);
  const seed = reflectivityFftSeed(reopened?.settings);
  const holdSeed = useSeedHold(!!seed, [active?.id]);
  const [col, setCol] = useState(seed?.col ?? defaultReductionColumn(columns)?.index ?? 0);
  const [isNeutron, setIsNeutron] = useState(() => seed?.isNeutron ?? xIsQ(active?.data));
  const [wavelength, setWavelength] = useState(seed?.wavelength ?? 1.5406);
  const [xMin, setXMin] = useState<number | null>(seed ? seed.xMin : null);
  const [xMax, setXMax] = useState<number | null>(seed ? seed.xMax : null);
  const [windowFn, setWindowFn] = useState<string>(seed?.windowFn ?? "hann");
  const [preprocess, setPreprocess] = useState<ReflFftPreprocess>(seed?.preprocess ?? "logR");
  const [maxThicknessNm, setMaxThicknessNm] = useState(seed?.maxThicknessNm ?? 500);
  const [peakProminence, setPeakProminence] = useState(seed?.peakProminence ?? 0.05);
  const [qcMode, setQcMode] = useState<"auto" | "set" | "off">(seed ? (typeof seed.criticalQ === "number" ? "set" : seed.criticalQ) : "auto");
  const [qcText, setQcText] = useState(seed && typeof seed.criticalQ === "number" ? String(seed.criticalQ) : "");
  const qcNumber = Number(qcText);
  const criticalQ: "auto" | "off" | number = qcMode === "set" ? qcNumber : qcMode;
  const [result, setResult] = useState<ReflectivityFftResult | null>(null);
  // What the shown result was computed from: the source worksheet and the settings
  // the run was made with (the commit key and the out-of-date stamp).
  const [ran, setRan] = useState<{ sourceId: string; sourceName: string; computedOn: string; inputs: unknown; pick: Record<string, unknown> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lane WB6: stamped with the key the run LAUNCHED with (see useFftThickness).
  const settings = useMemo<ReflectivityFftSettings>(
    () => ({ isNeutron, wavelength, xMin, xMax, windowFn, preprocess, maxThicknessNm, peakProminence, criticalQ }),
    [isNeutron, wavelength, xMin, xMax, windowFn, preprocess, maxThicknessNm, peakProminence, criticalQ],
  );
  const setCriticalQ = (q: "auto" | "off" | number): void => {
    setQcMode(typeof q === "number" ? "set" : q);
    setQcText(typeof q === "number" ? String(q) : "");
  };
  const runKey = JSON.stringify([datasetInputsToken(active), col, settings]);
  const stamp = useRunStamp(runKey);
  const stale = result !== null && stamp.stale;
  const settingsKey = JSON.stringify([col, settings]);
  const settingsRef = useLatestRef(settingsKey);
  const seq = useRef(0);

  useEffect(() => {
    if (holdSeed()) return; // a reopen's recorded settings, not the defaults
    seq.current += 1;
    stamp.record(null);
    setBusy(false);
    setResult(null);
    setRan(null);
    setError(null);
    setCol(defaultReductionColumn(columns)?.index ?? 0);
    setIsNeutron(xIsQ(active?.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits active.data/columns/holdSeed/stamp: re-default per dataset id only, not per edit
  }, [active?.id]);

  useFollowColumnPicks(active, (follow) => {
    const next = follow(col);
    if (next !== col) setCol(next ?? defaultReductionColumn(columns)?.index ?? 0);
  });

  async function compute(): Promise<void> {
    if (!active) return;
    if (!isNeutron && !(wavelength > 0)) {
      setError("wavelength is required for XRR (2θ) mode");
      return;
    }
    const qcProblem = criticalQProblem(settings);
    if (qcProblem) {
      setError(qcProblem);
      return;
    }
    const id = ++seq.current;
    const clickSettings = settingsKey;
    const clickKey = runKey;
    setBusy(true);
    setError(null);
    try {
      // #38 deferred edge: resolve the active dataset's full data first; a lazy
      // book's arrival moves the run key, so it commits before the key is taken.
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
      const res = await reflectivityFft(reflectivityFftBody(d, col, settings));
      if (id !== seq.current) return;
      stamp.record(launchKey);
      setRan({
        sourceId: ds.id, sourceName: ds.name, computedOn: analysisDataFingerprint(ds),
        inputs: { col, ...settings },
        pick: recordedPickExtra(ds.data.labels, [col]),
      });
      setResult(res);
      void import("./reflectivityFftPresetAdapter")
        .then((m) => m.recordReflectivityFftRun(m.presetFromPanel({ columns, col, settings })))
        .catch(() => undefined);
    } catch (e) {
      if (id !== seq.current) return;
      setError(e instanceof Error ? e.message : "reflectivity FFT failed");
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }

  const commit = useAnalysisCommit(result && ran && !stale ? {
    producer: REFL_FFT_PRODUCER,
    sourceId: ran.sourceId,
    computedOn: ran.computedOn,
    xKey: null, // the reflectivity is read against the worksheet's own X (reflectivityFftBody reads d.time)
    settings: { ...(ran.inputs as Record<string, unknown>), thicknessesNm: result.thicknesses_nm, filmClaim: result.film_thickness?.claim ?? null, n: result.thickness_axis.length },
    reopenExtra: ran.pick, // the column by position and name, so a reopen proves it is still there
    quiet: true, // the window keeps its own spectrum: a flip to the new sheet hid the result
    status: `added reflectivity-FFT spectrum (${result.thicknesses_nm.length} peak${result.thicknesses_nm.length === 1 ? "" : "s"})`,
    output: () => {
      const data = thicknessSpectrumData(result.thickness_axis, result.fft_magnitude, { reduction: "reflectivity-fft", thicknesses_nm: result.thicknesses_nm, film_claim: result.film_thickness?.claim ?? null });
      return { name: `${ran.sourceName} (refl FFT)`, data };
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
    setResult(null);
    setRan(null);
    setError(null);
  }

  return {
    active,
    columns,
    col,
    setCol,
    isNeutron,
    setIsNeutron,
    wavelength,
    setWavelength,
    xMin,
    xMax,
    setXMin,
    setXMax,
    windowFn,
    setWindowFn,
    preprocess,
    setPreprocess,
    maxThicknessNm,
    setMaxThicknessNm,
    peakProminence,
    setPeakProminence,
    settings,
    setCriticalQ,
    qcMode,
    setQcMode,
    qcText,
    setQcText,
    result,
    stale,
    busy,
    error,
    compute,
    toLibrary,
    addDisabledReason: stale ? "Out of date: the settings or rows changed since this result. Compute again." : commit.disabledReason,
    clear,
    fromResult: !!seed,
  };
}

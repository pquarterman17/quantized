// Optical gap (Tauc) workshop — state hook. Picks an energy/wavelength column
// and an absorption (or transmittance) column of the active dataset, runs the
// Tauc transform + linear-edge fit (/api/optical-gap, calc.optical_gap) and
// reports Eg with its uncertainty. The fit window is auto-detected until the
// user types one. "Add Tauc data" writes the transformed edge as a dataset.

import { useEffect, useMemo, useRef, useState } from "react";

import { taucFit, type TaucResult, type TaucSignal, type TaucXUnit, type TransitionKind } from "../../../lib/api/analysisExtras";
import { ROW_POLICY, type AnalysisInputs } from "../../../lib/analysisInputs";
import { fitRangeRecord, fitRangeSet } from "../../../lib/analysisRangeRule";
import { selectionItemForTool, useAnalysisSelection } from "../../../store/analysisSelection";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";
import { itemOnPicks, taucSubsetColumns } from "./opticalGapRows";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { rowRangeKey } from "../../../lib/rangedView";
import type { DataStruct } from "../../../lib/types";
import { useLatestRef } from "../../../lib/previewKey";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { afterCommit } from "../workbench/afterCommit";
import { useAnalysisInputs } from "../analysisselection/useAnalysisInputs";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { seedChoice, seedNumber, useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { useLoadColumns, parseField, pickColumns, pickUnit, validPick, type PickColumn } from "../analysisextras/columnPicks";
import { TAUC_SIGNAL_OPTIONS, TAUC_TRANSITION_OPTIONS, TAUC_X_UNIT_OPTIONS } from "./opticalGapOptions";

export interface OpticalGapState {
  hasData: boolean;
  inputs: AnalysisInputs;
  columns: PickColumn[];
  xCol: number;
  yCol: number;
  setXCol: (i: number) => void;
  setYCol: (i: number) => void;
  /** A preset sets the picks AND the unit and signal that go with them: the column-guess that follows a new pick must not overwrite them. */
  holdGuessFor: (xCol: number, yCol: number) => void;
  xUnit: TaucXUnit;
  setXUnit: (u: TaucXUnit) => void;
  signal: TaucSignal;
  setSignal: (s: TaucSignal) => void;
  percent: boolean;
  setPercent: (p: boolean) => void;
  thickness: string;
  setThickness: (v: string) => void;
  kind: TransitionKind;
  setKind: (k: TransitionKind) => void;
  eMin: string;
  eMax: string;
  setEMin: (v: string) => void;
  setEMax: (v: string) => void;
  busy: boolean;
  error: string | null;
  result: TaucResult | null;
  yLabel: string;
  fit: () => Promise<void>;
  addTaucData: () => void;
  /** Why "Add Tauc data" is disabled (already added, or nothing to add). */
  addDisabledReason: string | null;
  /** The output a commit replaces (opened from its result, Replace chosen), else null. */
  replacing: string | null;
  /** The panel started from a reopened result (the preset bar then says so). */
  fromResult: boolean;
}

/** X quantity from the column's unit, else from its values (a number above 30
 *  cannot be a photon energy in eV, so it is read as a wavelength in nm). */
export function guessXUnit(unit: string, x: number[]): TaucXUnit {
  if (/mev/i.test(unit)) return "meV";
  if (/ev/i.test(unit)) return "eV";
  if (/cm(\^?[-\u2212\u207b]\s*1|\u207b\u00b9)|1\s*\/\s*cm/i.test(unit)) return "cm-1";
  if (/nm/i.test(unit)) return "nm";
  if (/[\u00c5\u212b]|^\s*a(ng|\b)/i.test(unit)) return "A";
  if (/[\u00b5\u03bcu]m|micron/i.test(unit)) return "um";
  return maxFinite(x) > 30 ? "nm" : "eV";
}

/** Largest finite value (-Infinity when none). A loop: spreading a whole spectrum
 *  into Math.max throws once the column is large. */
function maxFinite(v: readonly number[]): number {
  let m = -Infinity;
  for (const n of v) if (Number.isFinite(n) && n > m) m = n;
  return m;
}

/** What the Y column holds, from its name and unit only (values cannot tell a
 *  0-100 absorption coefficient from a percent transmittance). Absorbance is its
 *  own choice (alpha only up to a constant); a reflectance column is never read
 *  as transmittance. Anything not recognised stays absorption. */
export function guessSignal(label: string, unit: string, y: number[]): { signal: TaucSignal; percent: boolean } {
  const text = `${label} ${unit}`;
  if (/reflect/i.test(text)) return { signal: "alpha", percent: false };
  if (/absorbance|^\s*(abs|a)\s*$/i.test(label)) return { signal: "absorbance", percent: false };
  if (/absor|alpha|\u03b1|cm/i.test(text)) return { signal: "alpha", percent: false };
  if (!(/transmi|%/i.test(text) || /^T(\b|$)/.test(label.trim()))) return { signal: "alpha", percent: false };
  return { signal: "transmittance", percent: unit.includes("%") || maxFinite(y) > 1.5 };
}

const OPTICAL_GAP_PRODUCER = { id: "optical-gap", label: "Optical gap", version: 1 } as const;
const X_UNITS: readonly TaucXUnit[] = TAUC_X_UNIT_OPTIONS.map((o) => o.value);
const SIGNALS: readonly TaucSignal[] = TAUC_SIGNAL_OPTIONS.map((o) => o.value);

export function useOpticalGap(): OpticalGapState {
  const active = useActiveDataset();
  const resolveDataset = useApp((s) => s.resolveDataset);
  const columns = useMemo(() => pickColumns(active), [active]);
  const load = useLoadColumns(true);

  // "Open in Optical gap" (lane RO): start from the recorded choices; the reset
  // and unit-guess effects leave them alone until a column pick changes.
  const seed = useReopenSeed(OPTICAL_GAP_PRODUCER.id, active?.id)?.settings;
  const text = (v: unknown): string => (typeof v === "string" ? v : "");
  const seededPicks: [number, number] | null = seed ? [seedNumber(seed.xCol, -1), seedNumber(seed.yCol, 0)] : null;
  const holdGuess = useRef(seededPicks?.join(":") ?? null);
  const holdSeed = useSeedHold(!!seed, [active?.id]);
  const [picks, setPicks] = useState<[number, number]>(() => seededPicks ?? [-1, 0]);
  const [xUnit, setXUnit] = useState<TaucXUnit>(() => seedChoice(seed?.xUnit, X_UNITS, "eV"));
  const [signal, setSignal] = useState<TaucSignal>(() => seedChoice(seed?.signal, SIGNALS, "alpha"));
  const [percent, setPercent] = useState(() => seed?.percent === true);
  const [thickness, setThickness] = useState(() => text(seed?.thickness));
  const [kind, setKind] = useState<TransitionKind>(() => seedChoice(seed?.kind, TAUC_TRANSITION_OPTIONS.map((t) => t.value), "direct"));
  const [eMin, setEMin] = useState(() => text(seed?.eMin));
  const [eMax, setEMax] = useState(() => text(seed?.eMax));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stored, setStored] = useState<{ key: string; res: TaucResult } | null>(null);

  const xCol = validPick(columns, picks[0], -1);
  const yCol = validPick(columns, picks[1], 0);
  // The shared input contract: the analysis view of the picked X and Y (the fit loads through it too).
  // The tool's own selection (never the focused window's): its subset range lives on the item for this worksheet.
  const own = useToolAnalysisSelection("optical-gap");
  const item = useMemo(() => {
    const found = active ? own?.items.find((entry) => entry.datasetId === active.id) : undefined;
    return found ? itemOnPicks(found, xCol, yCol) : null;
  }, [own, active, xCol, yCol]);
  // "Open in Optical gap" on a result fitted over a range: reopen on it. It is applied once, and the fit's own
  // predicate (opticalGapRows) refuses it, with the reason, when it no longer fits the worksheet.
  const seededRange = useRef(false);
  const recorded = seed?.fitRange as { x?: unknown; rows?: unknown } | undefined;
  useEffect(() => {
    if (seededRange.current || !recorded || !active || !own?.items.some((entry) => entry.datasetId === active.id)) return;
    seededRange.current = true;
    const pair = (v: unknown): [number, number] | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number") ? [v[0], v[1]] : null);
    const x = pair(recorded.x);
    const rows = pair(recorded.rows);
    if (x || rows) {
      useAnalysisSelection.getState().updateItem(active.id, {
        range: x ? { lo: x[0], hi: x[1], source: "typed" } : null, rowRange: rows ? { from: rows[0], to: rows[1] } : null,
      }, "optical-gap");
    }
  }, [recorded, active, own]);
  const inputs = useAnalysisInputs(item
    ? { selection: item, xKey: xCol, yKeys: [yCol], policy: ROW_POLICY.selection }
    : { xKey: xCol, yKeys: [yCol], policy: ROW_POLICY.analysisView });
  const rangeKey = JSON.stringify([fitRangeRecord(item), item?.rowIds ?? null]);
  const fingerprint = useMemo(() => (active && !active.pending ? analysisDataFingerprint(active) : "pending"), [active]);
  const key = [active?.id, fingerprint, rowRangeKey(inputs.ok ? inputs.rowRange : null), rangeKey, xCol, yCol, xUnit, signal, percent, thickness, kind, eMin, eMax].join(":");
  const result = stored && stored.key === key ? stored.res : null;
  const liveKey = useLatestRef(key);
  const settingsKey = JSON.stringify([xCol, yCol, xUnit, signal, percent, thickness, kind, eMin, eMax]);
  const settingsRef = useLatestRef(settingsKey);
  const hasData = !!active && columns.length >= 2;

  // A new dataset resets the picks and the fit window.
  useEffect(() => {
    if (holdSeed()) return; // a reopen's recorded choices, not the defaults
    setPicks([-1, 0]);
    setError(null);
    setEMin("");
    setEMax("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);
  // The picked columns say what the X unit and the signal are (re-read when a pick changes).
  useEffect(() => {
    if (!active) return;
    if (holdGuess.current === `${xCol}:${yCol}`) return; // the recorded unit and signal stand
    holdGuess.current = null;
    let live = true;
    load(active.id, [xCol, yCol]).then(
      (got) => {
        if (!live) return;
        const [x, y] = got.columns;
        setXUnit(guessXUnit(pickUnit(got.data, xCol), x));
        const guess = guessSignal(got.data.labels[yCol] ?? "", got.data.units[yCol] ?? "", y);
        setSignal(guess.signal);
        setPercent(guess.percent);
      },
      () => undefined, // a failed read keeps the current choices; Fit reports its own errors
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, xCol, yCol]);
  useFollowColumnPicks(active, (follow) => setPicks((p) => [follow(p[0]) ?? -1, follow(p[1]) ?? 0]));

  async function fit(): Promise<void> {
    if (!active) return;
    const lo = parseField(eMin);
    const hi = parseField(eMax);
    const t = parseField(thickness);
    if ((lo !== null && !Number.isFinite(lo)) || (hi !== null && !Number.isFinite(hi))) {
      setError("The fit range is not a number (leave it empty to detect the edge automatically).");
      return;
    }
    if (signal === "transmittance" && !(t !== null && t > 0)) {
      setError("Enter the film thickness (nm) to convert transmittance to absorption.");
      return;
    }
    const clickSettings = settingsKey;
    const clickKey = key;
    setBusy(true);
    setError(null);
    try {
      // A lazy book's arrival moves the key the result is stored under: install it,
      // let that commit land, then take the key this fit is asked with. With no wait
      // nothing can have changed, and the refs (which catch up in a passive effect)
      // may still trail the render this click came from, so the click's own key is
      // the truth: reading the refs there dropped a click made just after a commit.
      let launchKey = clickKey;
      if (active.pending) {
        await resolveDataset(active.id);
        await afterCommit();
        if (settingsRef.current !== clickSettings) return; // changed while the book loaded: this request carries the old ones
        launchKey = liveKey.current;
      }
      // A chosen range reads the tool's own subset (refused when it no longer fits); else the whole analysis view.
      const live = selectionItemForTool("optical-gap", active.id);
      let x: number[];
      let y: number[];
      if (live && (fitRangeSet(live) || live.rowIds !== null)) {
        const ds = await resolveDataset(active.id);
        if (!ds) throw new Error("The worksheet is no longer available; nothing was run.");
        [x, y] = taucSubsetColumns(ds, live, xCol, yCol, lo !== null || hi !== null) as [number[], number[]];
      } else {
        [x, y] = (await load(active.id, [xCol, yCol])).columns as [number[], number[]];
      }
      const res = await taucFit({
        x,
        y,
        x_unit: xUnit,
        signal,
        percent,
        thickness_nm: signal === "transmittance" ? (t as number) : signal === "absorbance" && t ? t : undefined,
        kind,
        e_min: lo ?? undefined,
        e_max: hi ?? undefined,
      });
      setStored({ key: launchKey, res });
      void import("./presetAdapter").then((m) => m.recordOpticalGapRun(m.presetFromPanel({ columns, xCol, yCol, xUnit, signal, percent, thickness, kind, eMin, eMax }))).catch(() => undefined);
    } catch (e) {
      setStored(null);
      setError(e instanceof Error ? e.message : "optical-gap fit failed");
    } finally {
      setBusy(false);
    }
  }

  const yLabel = `(αhν)^${Number((result?.gamma ?? 2).toPrecision(3))}`;

  // One undo step, no duplicates, stale when the source changes
  // (store/analysisOutputCommit.ts).
  const commit = useAnalysisCommit(result && active ? {
    producer: OPTICAL_GAP_PRODUCER,
    sourceId: active.id,
    computedOn: fingerprint,
    xKey: xCol < 0 ? null : xCol, // -1 is the time axis (C9)
    settings: {
      xCol, yCol, xUnit, signal, percent, thickness, kind, eMin, eMax,
      ...(fitRangeSet(item) ? { fitRange: fitRangeRecord(item) } : {}),
      eg: result.eg, egSe: result.eg_se, window: [result.e_min, result.e_max], n: result.energy.length,
    },
    status: `added the Tauc data (Eg = ${result.eg.toFixed(3)} eV)`,
    output: (source) => {
      const t = parseField(thickness);
      const order = result.energy.map((_, i) => i).sort((a, b) => result.energy[a] - result.energy[b]);
      const data: DataStruct = {
        time: order.map((i) => result.energy[i]),
        values: order.map((i) => [result.alpha[i], result.tauc[i]]),
        // Absorbance without a thickness gives alpha only up to a constant: no unit claimed.
        labels: [signal === "absorbance" && !t ? "α (∝ A)" : "α", yLabel],
        units: [signal === "absorbance" && !t ? "" : "cm⁻¹", ""],
        metadata: {
          x_column_name: "Photon energy",
          x_column_unit: "eV",
          tauc: {
            transition: result.kind,
            eg: result.eg,
            eg_se: result.eg_se,
            eg_se_fit: result.eg_se_fit,
            eg_window_sd: result.eg_window_sd,
            ci_level: result.level,
            eg_low: result.eg_lcl,
            eg_high: result.eg_ucl,
            window: [result.e_min, result.e_max],
            auto_window: result.auto_window,
            r2: result.r2,
          },
        },
      };
      return { name: `${source.name} (Tauc, ${result.label.toLowerCase()})`, data };
    },
  } : null);

  function addTaucData(): void {
    if (commit.disabledReason) return;
    commit.commit();
  }

  return {
    hasData,
    inputs,
    columns,
    xCol,
    yCol,
    setXCol: (i) => setPicks((p) => [i, p[1]]),
    setYCol: (i) => setPicks((p) => [p[0], i]),
    holdGuessFor: (x, y) => { holdGuess.current = `${x}:${y}`; },
    xUnit,
    setXUnit,
    signal,
    setSignal,
    percent,
    setPercent,
    thickness,
    setThickness,
    kind,
    setKind,
    eMin,
    eMax,
    setEMin,
    setEMax,
    busy,
    error,
    result,
    yLabel,
    fit,
    addTaucData,
    addDisabledReason: commit.disabledReason,
    replacing: commit.replacing,
    fromResult: !!seed,
  };
}

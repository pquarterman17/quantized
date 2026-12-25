// Pawley refinement state for the Reductions workshop.
// Uses the active XRD dataset's time axis as 2θ and a selected intensity channel.
// Raw data are never modified; the fitted model can be added as a linked derived dataset.
//
// Fails closed unless the x axis is demonstrably a 2θ scan in DEGREES
// (`pawleyAxisProblem`: the fitted-peak table's rule, tightened against other
// angles, 2-D datasets and out-of-range x): a q, time, temperature or phi axis
// would otherwise be refined as if it were 2θ and return a plausible,
// meaningless cell. Every
// other refusal (a non-physical cell, too few points, a vanished column) is
// named in `blockedReason` next to the disabled Refine button, the way
// useWilliamsonHall does it.
//
// Numeric inputs are held as the TEXT the user typed, so an emptied field is
// NaN and refused rather than silently sent as 0.

import { useEffect, useMemo, useRef, useState } from "react";

import { dropGapRows } from "../../../lib/api/finitePairs";
import type { CrystalStructure } from "../../../lib/api/structures";
import type { Cell, LatticePreset } from "../../../lib/crystalStructure";
import { pawleyRefine } from "../../../lib/api/reductions";
import { xChannelIdentity } from "../../../lib/peakTableFit";
import type { PawleyResult } from "../../../lib/reductionTypes";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import { rowStateIdentity } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";
import { wavelengthFromMetadata } from "../../../lib/xrdWavelength";
import { nextPlotObjectId } from "../../../store/idSeq";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { useLatestRef } from "../../../lib/previewKey";
import { afterCommit } from "../workbench/afterCommit";
import { datasetInputsToken } from "../workbench/inputsKey";
import { useRunStamp } from "../workbench/useRunStamp";
import { PAWLEY_PRODUCER, pawleyCommitSettings, pawleyModelOutput, type PawleyModelInput } from "./pawleyModelOutput";
import type { WindowReportSource } from "../../../store/windowReportSend";
import { pawleyReportSource } from "./pawleyReport";
import { pawleySeed } from "../../../lib/pawleyReopenSeed";
import { recordedPickExtra } from "../../../lib/reductionsReopenSeed";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";
import {
  PAWLEY_DEFAULT_FIELDS,
  PAWLEY_MAX_POINTS,
  type PawleyField,
  type PawleyCentering,
  type PawleyFields,
  type PawleyTie,
  parseField,
  pawleyAxisProblem,
  pawleyBody,
  pawleyInputProblem,
  pawleyNumbers,
  scanRange,
} from "./pawleyInputs";
import { defaultReductionColumn, reductionColumns, type ReductionColumn } from "./reductionColumns";

export type { PawleyCentering };

export interface PawleyState {
  active: Dataset | null;
  columns: ReductionColumn[];
  col: number;
  setCol: (v: number) => void;
  fields: PawleyFields;
  setField: (k: PawleyField, v: string) => void;
  tie: PawleyTie;
  setTie: (v: PawleyTie) => void;
  symmetry: PawleyCentering;
  setSymmetry: (v: PawleyCentering) => void;
  /** The wavelength field still holds the value read from the file. */
  wavelengthFromFile: boolean;
  refineCell: boolean;
  setRefineCell: (v: boolean) => void;
  result: PawleyResult | null;
  /** The shown result was refined under settings or rows that have since changed. */
  stale: boolean;
  /** The 2θ window the shown result was fit over. */
  fitRange: { min: number; max: number } | null;
  /** Whether the shown result refined the cell (the verdict depends on it). */
  fitRefined: boolean;
  busy: boolean;
  error: string | null;
  /** Why Refine must not be pressed, or null when every input is sound. */
  blockedReason: string | null;
  canCompute: boolean;
  compute: () => Promise<void>;
  toLibrary: () => void;
  /** Why "→ Library" is unavailable (out of date, or already added); null when it is enabled. */
  addDisabledReason: string | null;
  addReferenceLines: () => void;
  /** Why the saved reflections cannot be applied to the current plot. */
  referenceLinesBlockedReason: string | null;
  /** Fill the cell, tie and centering from a CIF's lattice preset. */
  applyLattice: (p: LatticePreset, source: CrystalStructure) => void;
  /** Set every cell, wavelength and profile field and the tie in one step (a preset): unlike `setTie` it copies nothing between fields. */
  applyFields: (next: PawleyFields, tie: PawleyTie) => void;
  /** What "Add to report" sends: the shown result with the inputs it was fitted from; null until one is shown and current. */
  reportSource: (() => WindowReportSource) | null;
  /** The section started from a reopened result (the preset bar then says so). */
  fromResult: boolean;
}

/** Which CIF a starting cell came from, recorded while the cell is unedited. */
interface LatticeSource {
  cell: Cell;
  ref: { name: string; source_name: string; space_group: string };
}

/** Everything `toLibrary` needs, frozen at the moment the fit returned, so a
 *  later edit to the panel or the source cannot relabel an old result. */
interface PawleyFitInput extends PawleyModelInput {
  /** The source worksheet's analysis-view fingerprint when this fit ran (the commit's out-of-date stamp). */
  computedOn: string;
  /** Exact source-data/exclusion/filter identity used by this fit. */
  sourceIdentity: readonly [unknown, unknown, unknown];
}

function sameSourceIdentity(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function reflectionTolerance(x: readonly number[], profileFwhm: number): number {
  // levels-allowlist: these are unique numeric scan coordinates, not categorical levels.
  const sorted = [...new Set(x.filter(Number.isFinite))].sort((a, b) => a - b);
  const steps = sorted.slice(1).map((value, index) => value - sorted[index]).filter((value) => value > 0);
  steps.sort((a, b) => a - b);
  const step = steps.length ? steps[Math.floor(steps.length / 2)] : 0;
  // Half a sampling step or one tenth of the profile width represents the
  // same drawable reflection; cap at 0.05° so coarse preview arrays do not
  // merge physically distinct lines.
  return Math.min(0.05, Math.max(1e-6, step * 0.5, profileFwhm * 0.1));
}

function hklLabel(hkl: readonly number[]): string {
  // Separators are required: (1 1 10), (11 1 0), and (1 -1 0) must remain
  // distinct scientific identities rather than all collapsing into a run of
  // digits whose signs and multi-digit indices are ambiguous.
  return `(${hkl.join(" ")})`;
}

const MEASURED_WAVELENGTH_KEYS = ["wavelength_a", "alpha_average"] as const;

export function usePawley(): PawleyState {
  const active = useActiveDataset();
  const setStatus = useApp((s) => s.setStatus);
  const plotXKey = useApp((s) => s.xKey);
  const columns = reductionColumns(active);

  // "Open in Pawley refinement" (OPEN_ITEMS row 12): start from the recorded settings
  // (the opener checked the recorded column is still in place); the per-dataset reset
  // below leaves them alone until the dataset changes.
  const reopened = useReopenSeed(PAWLEY_PRODUCER.id, active?.id, true);
  const seed = pawleySeed(reopened?.settings);
  const holdSeed = useSeedHold(!!seed, [active?.id]);
  const [col, setCol] = useState(seed?.col ?? defaultReductionColumn(columns)?.index ?? 0);
  const [fields, setFields] = useState<PawleyFields>(seed
    ? { ...seed.cell, wavelength: String(seed.wavelength), fwhm: String(seed.fwhm) } : PAWLEY_DEFAULT_FIELDS);
  const [tie, setTieState] = useState<PawleyTie>(seed?.tie ?? "abc");
  const [symmetry, setSymmetry] = useState<PawleyCentering>(seed?.symmetry ?? "P");
  const [fileWavelength, setFileWavelength] = useState<number | null>(null);
  const [refineCell, setRefineCell] = useState(seed?.refineCell ?? true);
  const [result, setResult] = useState<PawleyResult | null>(null);
  const [fitInput, setFitInput] = useState<PawleyFitInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latticeSource, setLatticeSource] = useState<LatticeSource | null>(null);
  // Lane WB6: the result is stamped with the key its run LAUNCHED with (every
  // setting that reaches the request plus the source rows' identity).
  const runKey = JSON.stringify([datasetInputsToken(active), col, fields, tie, symmetry, refineCell]);
  const stamp = useRunStamp(runKey);
  const stale = result !== null && stamp.stale;
  const settingsKey = JSON.stringify([col, fields, tie, symmetry, refineCell]);
  const settingsRef = useLatestRef(settingsKey);

  // Bumped on every dataset switch and every compute(); a completion whose
  // token is no longer current belongs to a dataset or click the user has
  // since left, and is discarded.
  const runToken = useRef(0);

  const activeId = active?.id;
  const activeMetadata = active?.data.metadata;
  useEffect(() => {
    if (holdSeed()) { // a reopen's recorded settings, not the defaults (the file's wavelength is still noted)
      setFileWavelength(wavelengthFromMetadata(activeMetadata));
      return;
    }
    runToken.current += 1;
    setCol(defaultReductionColumn(columns)?.index ?? 0);
    setResult(null);
    setFitInput(null);
    stamp.record(null);
    setError(null);
    setBusy(false);
    // Seed λ from the file, as Williamson-Hall and the peak table do; a typed
    // Cu default on a Mo pattern refines to a cell ~8 % too large. A dataset
    // that records none keeps whatever λ the user last had.
    const measured = wavelengthFromMetadata(activeMetadata);
    setFileWavelength(measured);
    if (measured != null) setFields((f) => ({ ...f, wavelength: String(measured) }));
    // Only a switch of dataset reseeds; a metadata edit on the same dataset
    // must not overwrite what the user typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits metadata/columns/holdSeed/stamp: reseed per dataset id only, never over typed values
  }, [activeId]);

  useFollowColumnPicks(active, (follow) => {
    const next = follow(col);
    // A lost pick that is now past the end stays, and Refine refuses it (blockedReason).
    if (next !== null) { if (next !== col) setCol(next); }
    else if (col < columns.length) setCol(defaultReductionColumn(columns)?.index ?? 0);
  });

  const setField = (k: PawleyField, v: string): void => setFields((f) => ({ ...f, [k]: v }));

  // Releasing a tie reveals b/c fields the user could not see: give them a's
  // value, which is what they were showing, rather than stale earlier text.
  const setTie = (next: PawleyTie): void => {
    setFields((f) => ({
      ...f,
      b: tie !== "none" && next === "none" ? f.a : f.b,
      c: tie === "abc" && next !== "abc" ? f.a : f.c,
    }));
    setTieState(next);
  };

  const applyLattice = (p: LatticePreset, src: CrystalStructure): void => {
    const c = p.cell;
    setFields((f) => ({
      ...f, a: String(c.a), b: String(c.b), c: String(c.c),
      alpha: String(c.alpha), beta: String(c.beta), gamma: String(c.gamma),
    }));
    setTieState(p.tie);
    if (p.centering) setSymmetry(p.centering);
    setLatticeSource({ cell: c, ref: { name: src.name, source_name: src.source_name, space_group: src.space_group } });
  };

  const xIdentity = active ? xChannelIdentity(active.data, null) : null;
  const numbers = pawleyNumbers(fields, tie);
  const colValid = active != null && col >= 0 && col < active.data.labels.length;

  const scan = useMemo(() => {
    if (!active || !colValid) return null;
    const read = measuredAnalysisData(active) ?? active.data; // the rows the fit reads (compute, below)
    const pairs = dropGapRows(read.time, read.values.map((row) => row[col]));
    return { n: pairs.keep.length, range: pairs.keep.length ? scanRange(pairs.x) : null };
  }, [active, col, colValid]);

  let blockedReason: string | null = null;
  if (active && xIdentity) {
    blockedReason =
      pawleyAxisProblem(xIdentity, active.data.metadata, scan?.range ?? null) ??
      (!colValid ? "pick an intensity channel" : null) ??
      pawleyInputProblem(numbers) ??
      (scan && scan.n >= 3 ? null : "need at least 3 finite points in the selected channel") ??
      (scan && scan.n > PAWLEY_MAX_POINTS
        ? `the scan has ${scan.n} points; the limit is ${PAWLEY_MAX_POINTS}`
        : null);
  }
  const canCompute = active != null && blockedReason == null;

  async function compute(): Promise<void> {
    if (!active || !canCompute || !xIdentity) return;
    const token = ++runToken.current;
    const clickSettings = settingsKey;
    const clickKey = runKey;
    const n = numbers;
    setBusy(true);
    setError(null);
    try {
      // The key this run LAUNCHES with is the click's own render key: the refs below catch
      // up in a passive effect, and a row or fingerprint change during the awaits must
      // leave the result stamped with the rows the click was made on (so it lands stale),
      // never current. Only a lazy book's arrival legitimately moves the key.
      const ds = await useApp.getState().resolveDataset(active.id);
      if (!ds) throw new Error("Could not load the full dataset.");
      // A lazy book's arrival moves the run key: let it commit, then take the key.
      if (active.pending) await afterCommit();
      if (token !== runToken.current) return;
      // The user changed a setting while the book loaded: this request carries the
      // old ones, so abandon it rather than stamp it with the new key.
      if (settingsRef.current !== clickSettings) return;
      const launchKey = active.pending ? stamp.launchKey() : clickKey;
      const d = measuredAnalysisData(ds) ?? ds.data;
      const pairs = dropGapRows(d.time, d.values.map((row) => row[col]));
      if (pairs.keep.length < 3) throw new Error("Pawley refinement needs at least 3 finite points.");
      const range = scanRange(pairs.x);
      if (!(range.max > range.min)) throw new Error("The scan covers a single 2θ value.");
      const res = await pawleyRefine(pawleyBody(pairs.x, pairs.y, range, { n, symmetry, tie, refineCell }));
      if (token !== runToken.current) return;
      const len = pairs.x.length;
      if (res.model.length !== len || res.residual.length !== len || res.background.length !== len) {
        throw new Error(`The backend returned ${res.model.length} model points for ${len} observed.`);
      }
      const measured: Record<string, unknown> = {};
      for (const k of MEASURED_WAVELENGTH_KEYS) {
        if (ds.data.metadata?.[k] != null) measured[k] = ds.data.metadata[k];
      }
      stamp.record(launchKey);
      setResult(res);
      void import("./pawleyPresetAdapter")
        .then((m) => m.recordPawleyRun(m.presetFromPanel({ columns, col, fields, tie, symmetry, refineCell })))
        .catch(() => undefined);
      setFitInput({
        x: pairs.x,
        y: pairs.y,
        range,
        sourceId: ds.id,
        sourceName: ds.name,
        computedOn: analysisDataFingerprint(ds),
        col,
        tie,
        label: ds.data.labels[col] || "Observed",
        unit: ds.data.units[col] || "",
        xLabel: xIdentity.xLabel,
        symmetry,
        wavelength: n.wavelength,
        profileFwhm: n.fwhm,
        refineCell,
        // Only while the refined start IS the preset's cell, untouched.
        startCellFrom: latticeSource && (["a", "b", "c", "alpha", "beta", "gamma"] as const)
          .every((k) => n[k] === latticeSource.cell[k]) ? latticeSource.ref : null,
        measured,
        pick: recordedPickExtra(ds.data.labels, [col]),
        sourceIdentity: rowStateIdentity(ds),
      });
    } catch (e) {
      if (token !== runToken.current) return;
      setResult(null);
      setFitInput(null);
      stamp.record(null);
      setError(e instanceof Error ? e.message : "Pawley refinement failed");
    } finally {
      if (token === runToken.current) setBusy(false);
    }
  }

  const commit = useAnalysisCommit(result && fitInput && !stale ? {
    producer: PAWLEY_PRODUCER,
    sourceId: fitInput.sourceId,
    computedOn: fitInput.computedOn,
    settings: pawleyCommitSettings(fitInput, result),
    xKey: null, // 2θ is the worksheet's own X (the fit reads d.time)
    status: "added Pawley observed/model/background/residual dataset",
    reopenExtra: fitInput.pick, // the column by position and name, so a reopen proves it is still there
    output: () => pawleyModelOutput(fitInput, result),
  } : null);

  function toLibrary(): void {
    if (!result || !fitInput || stale || commit.disabledReason) return;
    commit.commit();
  }

  function addReferenceLines(): void {
    if (!result || !fitInput || referenceLinesBlockedReason) return;
    const app = useApp.getState();
    // Imported phase-pattern sticks are comparison data, not manually
    // accepted Pawley peaks. Treating them as `saved` would silently suppress
    // calculated reflections at matching positions.
    const saved = app.refLines.filter((line) => line.axis === "x" && !line.stick && !line.edge).map((line) => line.value);
    const tolerance = reflectionTolerance(fitInput.x, fitInput.profileFwhm);
    const grouped: { value: number; labels: string[] }[] = [];
    for (const peak of result.peaks) {
      const value = peak.two_theta;
      if (!Number.isFinite(value) || value < fitInput.range.min || value > fitInput.range.max) continue;
      if (saved.some((other) => Math.abs(other - value) <= tolerance)) continue;
      const existing = grouped.find((item) => Math.abs(item.value - value) <= tolerance);
      if (existing) existing.labels.push(hklLabel(peak.hkl));
      else grouped.push({ value, labels: [hklLabel(peak.hkl)] });
    }
    if (grouped.length) {
      const groupId = nextPlotObjectId("pawley");
      const groupLabel = `${fitInput.sourceName} · Pawley reflections`;
      app.recordHistory("add phase reference lines");
      useApp.setState((state) => ({
        refLines: [...state.refLines, ...grouped.map(({ value, labels }) => ({
          id: nextPlotObjectId("ref"), axis: "x" as const, value,
          label: labels.join(", "), groupId, groupLabel,
        }))],
      }));
    }
    setStatus(grouped.length
      ? `added ${grouped.length} calculated reflection position${grouped.length === 1 ? "" : "s"} to the graph`
      : "calculated reflection positions are already on the graph");
  }

  const referenceLinesBlockedReason = result && fitInput
    ? active?.id !== fitInput.sourceId
      ? "Show the fitted source dataset before adding its reflection lines."
      : !sameSourceIdentity(rowStateIdentity(active), fitInput.sourceIdentity)
        ? "The source data or included rows changed after this fit. Refine again before adding reflection lines."
      : plotXKey !== null
        ? "Use the fitted dataset's 2θ time axis before adding its reflection lines."
        : stale
          ? "Out of date: the settings changed after this fit. Refine again before adding reflection lines."
          : null
    : null;

  const wavelengthFromFile = fileWavelength != null && parseField(fields.wavelength) === fileWavelength;

  return {
    active, columns, col, setCol,
    fields, setField, tie, setTie,
    symmetry, setSymmetry,
    wavelengthFromFile,
    refineCell, setRefineCell,
    result, stale, fitRange: fitInput?.range ?? null, fitRefined: fitInput?.refineCell ?? false,
    busy, error, blockedReason, canCompute, compute, toLibrary,
    addDisabledReason: stale ? "Out of date: the settings or rows changed since this fit. Refine again." : commit.disabledReason, addReferenceLines,
    referenceLinesBlockedReason, applyLattice,
    applyFields: (next, nextTie) => { setFields(next); setTieState(nextTie); },
    reportSource: result && fitInput && !stale ? () => pawleyReportSource(fitInput, result, fitInput.sourceId) : null,
    fromResult: !!seed,
  };
}

// Phase identification ▸ state. Holds the peak source and settings, asks the backend
// (calc/phase_match.py) and keeps the answer with the exact inputs it was computed from.
//
// - Late answers are dropped (useLatestRun: another run, another worksheet, unmount).
// - A changed input marks the result out of date (useRunStamp); Accept is then withheld.
// - Fail closed: a 2θ axis and a wavelength the file recorded or the user confirmed.

import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";

import { findXrdPeaks } from "../../../lib/api/peaks";
import { xrdMatch } from "../../../lib/api/reductions";
import { peakTableMatchesData } from "../../../lib/peakTableFreshness";
import { xChannelIdentity } from "../../../lib/peakTableFit";
import type { PhaseIdRecipe } from "../../../lib/phaseIdAnalysisResult";
import { plural } from "../../../lib/phaseIdWording";
import { CU_KA1_A } from "../../../lib/xrdIndex";
import { patternsFromRefLines, type XrdMatchResult } from "../../../lib/xrdMatch";
import { kaLinesFromMetadata, wavelengthFromMetadata } from "../../../lib/xrdWavelength";
import { selectionItemForTool } from "../../../store/analysisSelection";
import { useCrystalStructures } from "../../../store/crystalStructures";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { peakInputs } from "../peaks/peakInputs";
import { pawleyAxisProblem, scanRange } from "../reductions/pawleyInputs";
import { useLatestRun } from "../workbench/useLatestRun";
import { useRunStamp } from "../workbench/useRunStamp";
import {
  axisIsUnnamed, buildRequest, DEFAULT_SETTINGS, fittedProblem, fittedRows, foundRows, MAX_PEAKS, settingsProblem, structureNote, structureOf,
  typedRows, usedPeaks, type PeakRow, type PeakSourceKind, type PhaseIdSettings,
} from "./phaseIdInputModel";

const NONE: ReadonlySet<number> = new Set();

export interface PhaseIdAnswer {
  result: XrdMatchResult;
  recipe: PhaseIdRecipe;
  /** Phases that would fit at twice the tolerance, when none fits at the one set. */
  wider: { tolerance: number; names: string[] } | null;
  savedId: string | null;
}

const SHIFT_TEXT = { none: "none", zero: "zero error, refined", displacement: "sample displacement, refined" } as const;

export function usePhaseIdentify() {
  const active = useActiveDataset();
  const plotView = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const resolveDataset = useApp((s) => s.resolveDataset);
  const refLines = useApp((s) => s.refLines);
  const cifs = useCrystalStructures((s) => s.presets);
  const id = active?.id;
  const metaWavelength = wavelengthFromMetadata(active?.data.metadata);
  const ka2 = kaLinesFromMetadata(active?.data.metadata)?.ka2_a ?? null;

  const table = active?.peakTable?.provenance.datasetId === id ? active?.peakTable : null;
  const range = useMemo(() => {
    const x = active?.data.time.filter(Number.isFinite) ?? [];
    return x.length ? scanRange(x) : null;
  }, [active?.data]);
  const axisUnnamed = !!active && plotView === null && axisIsUnnamed(xChannelIdentity(active.data, null), range);
  const [axisSaid, setAxisSaid] = useState(false);
  const axisConfirmed = axisUnnamed && axisSaid;
  const tableProblem = useMemo(() => fittedProblem(table, !!table && !!active && peakTableMatchesData(table, active), axisConfirmed), [table, active, axisConfirmed]);
  const fitted = useMemo(() => (tableProblem ? [] : fittedRows(table)), [table, tableProblem]);

  const [chosen, setChosen] = useState<PeakSourceKind | null>(null);
  const source: PeakSourceKind = chosen ?? (fitted.length > 0 ? "fitted" : "plot");
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<PeakRow[] | null>(null);
  const [off, setOff] = useState<ReadonlySet<number>>(NONE);
  const [settings, setSettings] = useState<PhaseIdSettings>({ ...DEFAULT_SETTINGS, wavelength: String(metaWavelength ?? CU_KA1_A) });
  const [cifOff, setCifOff] = useState<ReadonlySet<string>>(new Set());
  const [confirmedFor, setConfirmedFor] = useState<string | null>(null);
  const [answer, setAnswer] = useState<PhaseIdAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"finding" | "matching" | "saving" | null>(null);
  const begin = useLatestRun(id);

  const patch = useCallback((p: Partial<PhaseIdSettings>) => setSettings((s) => ({ ...s, ...p })), []);

  // Another worksheet: its own wavelength, peaks and answer; the sample settings stay.
  const onWorksheet = useEffectEvent(() => {
    setChosen(null); setTyped(""); setFound(null); setOff(NONE); setConfirmedFor(null); setAxisSaid(false); setAnswer(null); setError(null); setBusy(null);
    patch({ wavelength: String(wavelengthFromMetadata(active?.data.metadata) ?? CU_KA1_A) });
  });
  useEffect(() => {
    onWorksheet();
  }, [id]);
  // Peaks found in the plotted pattern belong to its data and wavelength.
  const onPattern = useEffectEvent(() => {
    setFound(null);
    if (source === "plot") setOff(NONE); // `source` only says whose exclusions to clear
  });
  useEffect(() => {
    onPattern();
  }, [active?.data, plotView, yKeys, settings.wavelength]);

  const typedParsed = useMemo(() => typedRows(typed), [typed]);
  const rows: readonly PeakRow[] = source === "fitted" ? fitted : source === "typed" ? typedParsed.rows : found ?? [];
  const patterns = useMemo(() => patternsFromRefLines(refLines), [refLines]);
  const structures = useMemo(() => cifs.map((s) => {
    const made = structureOf(s);
    return { id: s.id, name: s.name, note: "problem" in made ? made.problem : structureNote(s), structure: "structure" in made ? made.structure : null };
  }), [cifs]);
  const usedStructures = structures.flatMap((s) => (s.structure && !cifOff.has(s.id) ? [s.structure] : []));

  const axisProblem = axisConfirmed ? null : !active ? "Select an XRD pattern in the Library."
    : plotView !== null ? "Plot the pattern against its own 2θ axis, not a worksheet column."
      : axisUnnamed ? "The file does not name its x axis: confirm that it is 2θ first."
        : pawleyAxisProblem(xChannelIdentity(active.data, null), active.data.metadata, range);
  const lambdaConfirmed = metaWavelength !== null || confirmedFor === settings.wavelength;
  const peaksProblem = source === "fitted" ? tableProblem
    : source === "typed" ? typedParsed.problem ?? (rows.length === 0 ? "Type at least one 2θ position." : null)
      : null;
  const problem = axisProblem
    ?? (range && !(range.max > range.min) ? "The scan covers no 2θ range." : null)
    ?? peaksProblem
    ?? (rows.length > MAX_PEAKS ? `At most ${MAX_PEAKS} peaks can be searched: take the weakest out.` : null)
    ?? settingsProblem(settings)
    ?? (!settings.builtin && !usedStructures.length && !(settings.sticks && patterns.length) ? "Choose at least one set of candidate phases." : null)
    ?? (!lambdaConfirmed ? "The file records no wavelength: confirm λ first." : null);

  const requestFor = (list: readonly PeakRow[], out: ReadonlySet<number>) => buildRequest({
    rows: list, off: out, settings, range: range ?? { min: 0, max: 180 }, ka2,
    patterns: settings.sticks ? patterns : [], structures: usedStructures,
  });
  const keyOf = (list: readonly PeakRow[], out: ReadonlySet<number>) => JSON.stringify([source, requestFor(list, out)]);
  const stamp = useRunStamp(keyOf(rows, off));

  async function findPeaks(): Promise<PeakRow[]> {
    if (!active) return [];
    const ds = (await resolveDataset(active.id)) ?? active;
    const item = selectionItemForTool("peaks", ds.id);
    const inputs = peakInputs(ds, item?.xKey ?? plotView, item?.yKeys ?? yKeys, seriesOrder, item);
    if (inputs.refusal) throw new Error(inputs.refusal);
    const lines = kaLinesFromMetadata(ds.data.metadata);
    const r = await findXrdPeaks({ x: inputs.x, y: inputs.y, ...(lines ?? { wavelength_a: Number(settings.wavelength) }) });
    return foundRows(r.peaks);
  }

  async function identify(): Promise<void> {
    if (problem || !active) return;
    const current = begin();
    setError(null);
    try {
      let list = rows;
      let out = off;
      if (source === "plot" && found === null) {
        setBusy("finding");
        list = await findPeaks();
        if (!current()) return;
        setFound([...list]);
        out = NONE;
        setOff(NONE);
        if (list.length === 0) throw new Error("No peaks were found in the plotted pattern. Fit them in Peaks, or type their positions.");
        if (list.length > MAX_PEAKS) throw new Error(`${list.length} peaks were found; at most ${MAX_PEAKS} can be searched. Fit the ones that matter in Peaks.`);
      }
      setBusy("matching");
      const body = requestFor(list, out);
      const result = await xrdMatch(body);
      const doubled = Math.min(5, body.tolerance * 2);
      // Nothing fits: would it at twice the tolerance? The usual cause is a calibration a little off.
      const second = result.phases.length === 0 && result.n_peaks > 1 && doubled > body.tolerance
        ? await xrdMatch({ ...body, tolerance: doubled }) : null;
      if (!current()) return;
      stamp.record(keyOf(list, out));
      setAnswer({
        result, savedId: null,
        wider: second?.phases.length ? { tolerance: doubled, names: [...new Set(second.phases.map((p) => p.name))] } : null,
        recipe: {
          peakSource: `${plural(usedPeaks(list, out), "peak")} ${source === "fitted" ? "from the fitted peak table" : source === "plot" ? "found in the plotted pattern" : "typed in"}`,
          wavelengthA: body.wavelength, toleranceDeg: body.tolerance,
          sample: settings.texture === "powder" ? "powder" : "textured film, one plane family",
          shift: SHIFT_TEXT[settings.shift], substrate: settings.substrate || "none", elements: body.elements?.join(" ") || "any",
          candidates: [settings.builtin ? "built-in phases" : "", ...usedStructures.map((s) => s.name), ...(settings.sticks ? patterns.map((p) => p.name) : [])].filter(Boolean).join(", "),
        },
      });
    } catch (e) {
      if (!current()) return;
      setAnswer(null);
      stamp.record(null);
      setError(e instanceof Error ? e.message : "Phase identification failed.");
    } finally {
      if (current()) setBusy(null);
    }
  }

  async function accept(): Promise<void> {
    if (!active || !answer || answer.savedId || stamp.stale || busy || answer.result.phases.length === 0) return;
    const current = begin();
    setBusy("saving");
    try {
      const saved = await (await import("../../../store/phaseId")).acceptPhases(active, answer.recipe, answer.result);
      if (current() && saved) setAnswer((a) => (a ? { ...a, savedId: saved } : a));
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : "Could not save the identification.");
    } finally {
      if (current()) setBusy(null);
    }
  }

  return {
    source, setSource: (s: PeakSourceKind) => { setChosen(s); setOff(NONE); },
    fittedCount: fitted.length, tableProblem, typed, setTyped: (t: string) => { setTyped(t); setOff(NONE); },
    rows, off, found: found !== null,
    toggleRow: (i: number) => setOff((o) => { const n = new Set(o); if (!n.delete(i)) n.add(i); return n; }),
    settings, patch,
    lambdaRecorded: metaWavelength !== null, lambdaConfirmed,
    confirmLambda: (on: boolean) => setConfirmedFor(on ? settings.wavelength : null),
    axisUnnamed, axisSaid, setAxisSaid,
    structures, cifOff, toggleCif: (cif: string) => setCifOff((o) => { const n = new Set(o); if (!n.delete(cif)) n.add(cif); return n; }),
    stickCount: patterns.length,
    problem, error, busy, answer, stale: answer !== null && stamp.stale,
    identify, accept,
  };
}

export type PhaseIdentify = ReturnType<typeof usePhaseIdentify>;

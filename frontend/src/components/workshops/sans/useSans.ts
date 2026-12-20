// Small-angle scattering window — state hook. Picks Q, I, dI (and dQl) of the active
// worksheet, runs the Guinier, power-law or derived-plot route (/api/sans) and keeps the
// result only while the settings and rows it was computed from still stand. "Add to
// Library" writes the plotted curve as a worksheet; the table is copied or saved from here.

import { useEffect, useMemo, useState } from "react";

import { sansGuinier, sansPowerLaw, sansTransform, type GuinierResult, type PowerLawResult, type SansTransformResult } from "../../../lib/api/sans";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { DataStruct } from "../../../lib/types";
import { useActiveDataset } from "../../../store/useApp";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { parseField, pickColumns, useLoadColumns, validPick, pickUnit } from "../analysisextras/columnPicks";
import { guessPicks, guessQUnit, slitLength, type QUnit, type SansPicks } from "./sansInput";
import { sansOutput } from "./sansOutput";

export type SansMode = "guinier" | "power" | "derived";
export type GuinierForm = "sphere" | "rod" | "disc";
export type DerivedKind = "kratky" | "porod" | "zimm" | "guinier" | "kratky_dimensionless";
export type BackgroundMode = "fit" | "zero" | "hold";

export interface SansData { q: number[]; i: number[]; di: number[] | null; slit: number | null }
export type SansRun =
  | { mode: "guinier"; res: GuinierResult; data: SansData }
  | { mode: "power"; res: PowerLawResult; data: SansData }
  | { mode: "derived"; res: SansTransformResult; data: SansData };

const PRODUCER = { id: "sans", label: "Small-angle scattering", version: 1 } as const;

export function useSans() {
  const active = useActiveDataset();
  const columns = useMemo(() => pickColumns(active), [active]);
  const load = useLoadColumns(true);
  const [picks, setPicks] = useState<SansPicks>({ q: -1, i: 0, di: null, dql: null });
  const [qUnit, setQUnit] = useState<QUnit>("1/A");
  const [mode, setMode] = useState<SansMode>("guinier");
  const [form, setForm] = useState<GuinierForm>("sphere");
  const [auto, setAuto] = useState(true);
  const [qMin, setQMin] = useState("");
  const [qMax, setQMax] = useState("");
  const [nFixed, setNFixed] = useState("");
  const [bgMode, setBgMode] = useState<BackgroundMode>("fit");
  const [bgValue, setBgValue] = useState("");
  const [kind, setKind] = useState<DerivedKind>("kratky");
  const [rg, setRg] = useState("");
  const [i0, setI0] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stored, setStored] = useState<{ key: string; run: SansRun } | null>(null);

  const valid = (c: number | null, fallback: number | null): number | null =>
    c === null ? null : columns.some((x) => x.index === c) ? c : fallback;
  const qCol = validPick(columns, picks.q, -1);
  const iCol = validPick(columns, picks.i, 0);
  const diCol = valid(picks.di, null);
  const dqlCol = valid(picks.dql, null);

  // A new worksheet: read the columns and the Q unit from the names it gave.
  useEffect(() => {
    if (!active) return;
    const p = guessPicks(active.data);
    setPicks(p);
    setQUnit(guessQUnit(pickUnit(active.data, p.q), p.q < 0 ? String(active.data.metadata?.["x_column_name"] ?? "") : active.data.labels[p.q] ?? ""));
    setError(null);
    setQMin("");
    setQMax("");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-guess per worksheet, not per edit
  }, [active?.id]);

  const fingerprint = useMemo(() => (active && !active.pending ? analysisDataFingerprint(active) : "pending"), [active]);
  const settings = {
    mode, form, auto, qMin, qMax, nFixed, bgMode, bgValue, kind, rg, i0, qCol, iCol, diCol, dqlCol, qUnit,
  };
  const key = JSON.stringify([active?.id, fingerprint, settings]);
  const run = stored && stored.key === key ? stored.run : null;
  const hadResult = stored !== null && run === null;

  async function compute(): Promise<void> {
    if (!active) return;
    const lo = parseField(qMin);
    const hi = parseField(qMax);
    if ([lo, hi].some((v) => v !== null && !Number.isFinite(v))) {
      setError("The Q limits must be numbers (leave them empty for the whole curve).");
      return;
    }
    const clickKey = key;
    setBusy(true);
    setError(null);
    try {
      const wanted = [qCol, iCol, ...(diCol !== null ? [diCol] : []), ...(dqlCol !== null ? [dqlCol] : [])];
      const got = await load(active.id, wanted);
      const cols = got.columns as number[][];
      let at = 2;
      const data: SansData = { q: cols[0]!, i: cols[1]!, di: diCol !== null ? cols[at++]! : null, slit: null };
      if (dqlCol !== null) data.slit = slitLength(cols[at]);
      const base = { q: data.q, i: data.i, di: data.di ?? undefined, q_unit: qUnit, i_unit: iUnitOf(got.data, iCol), slit_length: data.slit ?? undefined };
      if (mode === "guinier") {
        const res = await sansGuinier({ ...base, form, auto, q_min: lo ?? undefined, q_max: hi ?? undefined });
        setStored({ key: clickKey, run: { mode, res, data } });
      } else if (mode === "power") {
        const n = parseField(nFixed);
        const b = parseField(bgValue);
        if ((n !== null && !Number.isFinite(n)) || (b !== null && !Number.isFinite(b))) throw new Error("The exponent and the background must be numbers.");
        if (bgMode === "hold" && b === null) throw new Error("Give the background value to hold, or choose another background setting.");
        const res = await sansPowerLaw({
          ...base, q_min: lo ?? undefined, q_max: hi ?? undefined, n_fixed: n ?? undefined,
          fit_background: bgMode === "fit", background: bgMode === "hold" ? b : bgMode === "zero" ? 0 : (b ?? undefined),
        });
        setStored({ key: clickKey, run: { mode, res, data } });
      } else {
        const g = parseField(rg);
        const z = parseField(i0);
        const res = await sansTransform({ ...base, kind, rg: g ?? undefined, i0: z ?? undefined, q_min: lo ?? undefined, q_max: hi ?? undefined });
        setStored({ key: clickKey, run: { mode, res, data } });
      }
    } catch (e) {
      setStored(null);
      setError(e instanceof Error ? e.message : "The small-angle analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  const commit = useAnalysisCommit(run && active ? {
    producer: PRODUCER,
    sourceId: active.id,
    computedOn: fingerprint,
    xKey: qCol < 0 ? null : qCol,
    settings: { ...settings, n: run.data.q.length },
    quiet: true, // the window keeps its own result: a flip to the new sheet would move its column picks
    status: "added the small-angle curve",
    output: (source) => sansOutput(run, source.name, qUnit, iUnitOf(source.data, iCol)),
  } : null);

  return {
    active, columns, picks: { q: qCol, i: iCol, di: diCol, dql: dqlCol }, setPicks, qUnit, setQUnit,
    mode, setMode, form, setForm, auto, setAuto, qMin, setQMin, qMax, setQMax,
    nFixed, setNFixed, bgMode, setBgMode, bgValue, setBgValue, kind, setKind, rg, setRg, i0, setI0,
    busy, error, run, stale: hadResult, compute, iUnit: active ? iUnitOf(active.data, iCol) : "",
    addDisabledReason: commit.disabledReason, addToLibrary: () => { if (!commit.disabledReason) commit.commit(); },
  };
}

function iUnitOf(d: DataStruct, col: number): string {
  return d.units[col] || "1/cm";
}

export type SansState = ReturnType<typeof useSans>;

// Small-angle scattering window — state hook. Picks Q, I, dI (and dQl) of the active
// worksheet, runs the Guinier, power-law or derived-plot route (/api/sans) and keeps the
// result only while the settings and rows it was computed from still stand. "Add to
// Library" writes the plotted curve as a worksheet; the table is copied or saved from here.

import { useEffect, useMemo, useRef, useState } from "react";

import { sansGuinier, sansModelFit, sansPowerLaw, sansTransform, type GuinierResult, type ModelFitResult, type PowerLawResult, type SansTransformResult } from "../../../lib/api/sans";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { DataStruct } from "../../../lib/types";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useSeedRecordedRange } from "../analysisselection/useSeedRecordedRange";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { useFollowColumnPicks } from "../useFollowColumnPicks";
import { useSansModel } from "./useSansModel";
import { parseField, pickColumns, useLoadColumns, validPick, pickUnit } from "../analysisextras/columnPicks";
import { guessPicks, guessQUnit, slitLength, type QUnit, type SansPicks } from "./sansInput";
import { sansSheet } from "./sansOutput";
import { useLatestRun } from "../workbench/useLatestRun";
import { seedChoice, seedNumber, useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";

export type SansMode = "guinier" | "power" | "model" | "derived";
export type GuinierForm = "sphere" | "rod" | "disc";
export type DerivedKind = "kratky" | "porod" | "zimm" | "guinier" | "kratky_dimensionless";
export type BackgroundMode = "fit" | "zero" | "hold";

export interface SansData { q: number[]; i: number[]; di: number[] | null; slit: number | null; dq: number[] | null }
export type SansRun =
  | { mode: "guinier"; res: GuinierResult; data: SansData }
  | { mode: "power"; res: PowerLawResult; data: SansData }
  | { mode: "model"; res: ModelFitResult; data: SansData }
  | { mode: "derived"; res: SansTransformResult; data: SansData };

const PRODUCER = { id: "sans", label: "Small-angle scattering", version: 1 } as const;

export function useSans() {
  // The window follows the active worksheet, except onto this tool's own output (the sheet or figure it just
  // added): there it stays on the worksheet it was run on, so a result is not lost to the figure it made.
  const focused = useActiveDataset();
  const onOwnOutput = useApp((st) => !!focused && st.analysisResults.some((r) => r.producer.id === PRODUCER.id && r.outputs.some((o) => o.datasetId === focused.id)));
  const [heldId, setHeldId] = useState<string | null>(null);
  useEffect(() => {
    if (focused && !onOwnOutput) setHeldId(focused.id);
  }, [focused, onOwnOutput]);
  const held = useApp((st) => (heldId ? st.datasets.find((d) => d.id === heldId) ?? null : null));
  const active = onOwnOutput && held ? held : focused;
  const columns = useMemo(() => pickColumns(active), [active]);
  const load = useLoadColumns(true);
  // "Open in Small-angle scattering": start from the recorded settings (read once, only on the recorded source).
  const seed = useReopenSeed(PRODUCER.id, active?.id)?.settings;
  const holdSeed = useSeedHold(!!seed, [active?.id]);
  const text = (v: unknown): string => (typeof v === "string" ? v : "");
  const col = (v: unknown): number | null => (typeof v === "number" ? v : null);
  const [picks, setPicks] = useState<SansPicks>(() => ({ q: seedNumber(seed?.qCol, -1), i: seedNumber(seed?.iCol, 0), di: col(seed?.diCol), dql: col(seed?.dqlCol), dq: col(seed?.dqCol) }));
  const [qUnit, setQUnitRaw] = useState<QUnit>(() => seedChoice(seed?.qUnit, ["1/A", "1/nm"] as const, "1/A"));
  const [qUnitAssumed, setQUnitAssumed] = useState(() => !seed || seed.qUnitAssumed === true);
  const setQUnit = (u: QUnit): void => { setQUnitRaw(u); setQUnitAssumed(false); };
  const [mode, setMode] = useState<SansMode>(() => seedChoice(seed?.mode, ["guinier", "power", "model", "derived"] as const, "guinier"));
  const [form, setForm] = useState<GuinierForm>(() => seedChoice(seed?.form, ["sphere", "rod", "disc"] as const, "sphere"));
  const [auto, setAuto] = useState(() => seed?.auto !== false);
  const model = useSansModel(mode === "model" || seed?.mode === "model", seed);
  const [nFixed, setNFixed] = useState(() => text(seed?.nFixed));
  const [bgMode, setBgMode] = useState<BackgroundMode>(() => seedChoice(seed?.bgMode, ["fit", "zero", "hold"] as const, "fit"));
  const [bgValue, setBgValue] = useState(() => text(seed?.bgValue));
  const [kind, setKind] = useState<DerivedKind>(() => seedChoice(seed?.kind, ["kratky", "porod", "zimm", "guinier", "kratky_dimensionless"] as const, "kratky"));
  const [rg, setRg] = useState(() => text(seed?.rg));
  const [i0, setI0] = useState(() => text(seed?.i0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stored, setStored] = useState<{ key: string; run: SansRun } | null>(null);

  const valid = (c: number | null, fallback: number | null): number | null =>
    c === null ? null : columns.some((x) => x.index === c) ? c : fallback;
  const qCol = validPick(columns, picks.q, -1);
  const iCol = validPick(columns, picks.i, 0);
  const diCol = valid(picks.di, null);
  const dqlCol = valid(picks.dql, null);
  const dqCol = valid(picks.dq, null);

  // The Q range is the window's range on the main plot (typed boxes and drag handles are one thing). Each analysis
  // keeps its own: the Guinier range is not the power-law range.
  const own = useToolAnalysisSelection("sans");
  const sheetItem = active ? own?.items.find((entry) => entry.datasetId === active.id) : undefined;
  // The plot's selection moves to the sheet or figure this window just made and drops the item of the worksheet it ran
  // on: the range it ran with is then remembered, so the result does not go out of date by itself.
  const remembered = useRef<{ id: string; range: { lo: number; hi: number } | null } | null>(null);
  if (active && sheetItem) remembered.current = { id: active.id, range: sheetItem.range ? { lo: sheetItem.range.lo, hi: sheetItem.range.hi } : null };
  const range = sheetItem ? sheetItem.range ?? null : active && remembered.current?.id === active.id ? remembered.current.range : null;
  const qMin = range ? String(range.lo) : "";
  const qMax = range ? String(range.hi) : "";
  useSeedRecordedRange("sans", active?.id, seed && text(seed.qMin) && text(seed.qMax) ? { x: [Number(seed.qMin), Number(seed.qMax)] } : undefined, own);
  const kept = useRef<{ mode: SansMode; ranges: Partial<Record<SansMode, { lo: number; hi: number } | null>> }>({ mode, ranges: {} });
  useEffect(() => {
    const prev = kept.current;
    if (prev.mode === mode) return;
    prev.ranges[prev.mode] = range ? { lo: range.lo, hi: range.hi } : null;
    prev.mode = mode;
    const back = prev.ranges[mode];
    if (active) useAnalysisSelection.getState().updateItem(active.id, { range: back ? { ...back, source: "typed" } : null }, "sans");
  }, [mode, range, active]); // returns early unless the analysis changed

  // A new worksheet: read the columns and the Q unit from the names it gave.
  useEffect(() => {
    if (!active || holdSeed()) return; // a reopen's recorded choices, not the defaults
    const p = guessPicks(active.data);
    setPicks(p);
    const known = guessQUnit(pickUnit(active.data, p.q), p.q < 0 ? String(active.data.metadata?.["x_column_name"] ?? "") : active.data.labels[p.q] ?? "");
    setQUnitRaw(known ?? "1/A");
    setQUnitAssumed(known === null); // the column named no unit: 1/Å is assumed, and said so
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omits active/holdSeed: guess once per worksheet id; an edit must not overwrite the picks
  }, [active?.id]);

  useFollowColumnPicks(active, (follow) => {
    const opt = (c: number | null): number | null => (c === null ? null : follow(c));
    const next: SansPicks = { q: follow(picks.q) ?? -1, i: follow(picks.i) ?? 0, di: opt(picks.di), dql: opt(picks.dql), dq: opt(picks.dq) };
    if (JSON.stringify(next) !== JSON.stringify(picks)) setPicks(next);
  });

  const fingerprint = useMemo(() => (active && !active.pending ? analysisDataFingerprint(active) : "pending"), [active]);
  const settings = {
    mode, form, auto, qMin, qMax, nFixed, bgMode, bgValue, kind, rg, i0, qCol, iCol, diCol, dqlCol, dqCol, qUnit, qUnitAssumed,
    modelName: model.name, modelRows: model.rows,
  };
  const key = JSON.stringify([active?.id, fingerprint, settings]);
  const run = stored && stored.key === key ? stored.run : null;
  const hadResult = stored !== null && run === null;

  const beginRun = useLatestRun(active?.id);
  async function compute(): Promise<void> {
    if (!active) return;
    const lo = parseField(qMin);
    const hi = parseField(qMax);
    const clickKey = key;
    const current = beginRun();
    setBusy(true);
    setError(null);
    try {
      const wanted = [qCol, iCol, ...(diCol !== null ? [diCol] : []), ...(dqlCol !== null ? [dqlCol] : []), ...(dqCol !== null ? [dqCol] : [])];
      const got = await load(active.id, wanted);
      const cols = got.columns as number[][];
      let at = 2;
      const data: SansData = { q: cols[0]!, i: cols[1]!, di: diCol !== null ? cols[at++]! : null, slit: null, dq: null };
      if (dqlCol !== null) data.slit = slitLength(cols[at++]);
      if (dqCol !== null) data.dq = cols[at++]!;
      const base = { q: data.q, i: data.i, di: data.di ?? undefined, q_unit: qUnit, i_unit: iUnitOf(got.data, iCol) || undefined, slit_length: data.slit ?? undefined, dq: data.dq ?? undefined };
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
      } else if (mode === "model") {
        const spec = model.spec;
        if (!spec) throw new Error(model.loadError ?? "The model list is still loading. Try again in a moment.");
        const starts = model.rows.map((r, k) => {
          const v = parseField(r.start);
          if (v !== null && !Number.isFinite(v)) throw new Error(`The start value of ${spec.paramNames[k]} must be a number.`);
          return v ?? (r.held ? spec.p0[k]! : null);
        });
        const res = await sansModelFit({ ...base, model: spec.name, q_min: lo ?? undefined, q_max: hi ?? undefined, p0: starts, fixed: model.rows.map((r) => r.held) });
        setStored({ key: clickKey, run: { mode, res, data } });
      } else {
        const g = parseField(rg);
        const z = parseField(i0);
        const res = await sansTransform({ ...base, kind, rg: g ?? undefined, i0: z ?? undefined, q_min: lo ?? undefined, q_max: hi ?? undefined });
        setStored({ key: clickKey, run: { mode, res, data } });
      }
    } catch (e) {
      if (!current()) return;
      setStored(null);
      setError(e instanceof Error ? e.message : "The small-angle analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  const iUnit = active ? iUnitOf(active.data, iCol) : "";
  // The sheet only (the window keeps its own result: a flip to the new sheet would move its column picks).
  const commit = useAnalysisCommit(run && active ? {
    producer: PRODUCER,
    sourceId: active.id,
    computedOn: fingerprint,
    xKey: qCol < 0 ? null : qCol,
    settings: { ...settings, n: run.data.q.length },
    quiet: true,
    status: "added the small-angle curve",
    output: (source) => {
      const sheet = sansSheet(run, source.name, qUnit, iUnitOf(source.data, iCol));
      return { name: sheet.name, data: sheet.data, errorRoles: sheet.errorRoles };
    },
  } : null);

  return {
    active, columns, picks: { q: qCol, i: iCol, di: diCol, dql: dqlCol, dq: dqCol }, setPicks, qUnit, setQUnit,
    mode, setMode, form, setForm, auto, setAuto, qMin, qMax, model,
    nFixed, setNFixed, bgMode, setBgMode, bgValue, setBgValue, kind, setKind, rg, setRg, i0, setI0,
    busy, error, run, stale: hadResult, compute, iUnit, qUnitAssumed, commit, fingerprint, settings,
    addDisabledReason: commit.disabledReason, addToLibrary: () => { if (!commit.disabledReason) commit.commit(); },
  };
}

/** The intensity unit the file gave, or "" (nothing is assumed: an unscaled file is not in 1/cm). */
function iUnitOf(d: DataStruct, col: number): string {
  return d.units[col] ?? "";
}

export type SansState = ReturnType<typeof useSans>;

// Force-curve window state: the worksheet's columns, the settings the user can
// override, the analysis (run again, debounced, whenever a setting changes) and
// the Library output. Logic only; the view is ForceCurvePanel.

import { useEffect, useMemo, useRef, useState } from "react";

import { forceAnalyze, forceHeader, type ForceHeader, type ForceResult } from "../../../lib/api/forceCurve";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import type { DataStruct } from "../../../lib/types";
import { useActiveDataset } from "../../../store/useApp";
import { useAnalysisCommit } from "../resultcommit/useAnalysisCommit";
import { pickColumns, pickUnit, useLoadColumns, validPick, type PickColumn } from "../analysisextras/columnPicks";
import { DEFAULT_SETTINGS, forceBody, type ForceSettings } from "./forceRequest";
import { columnUnit, DEFL_UNITS, followUnit, guessForcePicks, knownUnit, ownZ, retractUnitProblem, retractZ, Z_UNITS, type ForcePicks } from "./forceGuess";

const PRODUCER = { id: "force-curve", label: "Force curve", version: 1 } as const;

export interface ForceState {
  hasData: boolean;
  columns: PickColumn[];
  picks: ForcePicks;
  setPicks: (p: Partial<ForcePicks>) => void;
  s: ForceSettings;
  set: (p: Partial<ForceSettings>) => void;
  header: ForceHeader | null;
  busy: boolean;
  error: string | null;
  result: ForceResult | null;
  fileName: string;
  names: { z: string; defl: string; retract: string | null };
  stated: { z: string; defl: string };
  addDisabledReason: string | null;
  addToLibrary: () => void;
}

export function curveOutput(res: ForceResult, name: string): { name: string; data: DataStruct } {
  const sep = res.branches.every((b) => b.separation);
  const force = res.branches.every((b) => b.force);
  const xs: number[] = [];
  const cols: (number | null)[][] = res.branches.map(() => []);
  res.branches.forEach((b, bi) => {
    const x = sep ? b.separation! : b.z;
    const y = force ? b.force! : b.deflection.map((u, i) => u - b.baseline[i]!);
    x.forEach((v, i) => {
      xs.push(v);
      cols.forEach((c, k) => c.push(k === bi ? y[i]! : null));
    });
  });
  const yUnit = force ? "nN" : res.unit;
  return {
    name: `${name} (force curve)`,
    data: {
      time: xs,
      values: xs.map((_, r) => cols.map((c) => c[r] ?? NaN)),
      labels: res.branches.map((b) => `${b.name[0]!.toUpperCase()}${b.name.slice(1)} ${force ? "force" : "deflection"}`),
      units: res.branches.map(() => yUnit),
      metadata: {
        x_column_name: sep ? "Tip-sample separation" : "Z",
        x_column_unit: "nm",
        notes: [...res.notes, ...res.warnings],
        force_curve: Object.fromEntries(Object.entries(res.quantities).map(([k, q]) => [k, { value: q.value, error: q.error, unit: q.unit, source: q.source }])),
      },
    },
  };
}

export function useForceCurve(): ForceState {
  const active = useActiveDataset();
  const columns = useMemo(() => pickColumns(active), [active]);
  const load = useLoadColumns(false);
  const [picks, setPicksRaw] = useState<ForcePicks>(() => guessForcePicks(columns, active?.data.metadata));
  const [s, setS] = useState<ForceSettings>(DEFAULT_SETTINGS);
  const [header, setHeader] = useState<ForceHeader | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stored, setStored] = useState<{ key: string; res: ForceResult } | null>(null);
  const ticket = useRef(0);
  const fingerprint = useMemo(() => (active && !active.pending ? analysisDataFingerprint(active) : "pending"), [active]);

  const z = validPick(columns, picks.z, -1);
  const defl = validPick(columns, picks.defl, 0);
  const retract = picks.layout === "columns" && picks.retract !== null ? validPick(columns, picks.retract, 0) : null;
  const zr = retractZ(active?.data.metadata, columns, z, defl, retract);
  /** What the picked columns say their units are ("" = nothing). */
  const stated = { z: active ? pickUnit(active.data, z) : "", defl: active ? pickUnit(active.data, defl) : "" };
  const label = (i: number | null): string => (i === null ? "" : columns.find((c) => c.index === i)?.label ?? "");

  // A new worksheet: guess the picks and units afresh.
  useEffect(() => {
    if (!active) return;
    const g = guessForcePicks(pickColumns(active), active.data.metadata);
    setPicksRaw(g);
    setStored(null);
    setError(null);
    setS((prev) => ({
      ...DEFAULT_SETTINGS,
      layout: g.layout,
      zUnit: columnUnit(pickUnit(active.data, g.z), Z_UNITS, "nm"),
      deflUnit: columnUnit(pickUnit(active.data, g.defl), DEFL_UNITS, knownUnit(prev.deflUnit, DEFL_UNITS) || "V"),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `active` omitted: only a worksheet switch resets the user's settings
  }, [active?.id]);

  // The file header's calibration, re-read when a re-import brings other metadata. A typed value stays.
  const metadata = active?.data.metadata;
  const headerKey = useMemo(() => JSON.stringify(metadata ?? {}), [metadata]);
  useEffect(() => {
    if (!active) return;
    setHeader(null);
    let live = true;
    forceHeader(active.data.metadata ?? {}).then((h) => {
      if (!live) return;
      setHeader(h);
      const next = (old: ForceSettings["spring"], found: ForceHeader["spring_constant"]): ForceSettings["spring"] => {
        if (old.source !== "file" && old.text !== "") return old;
        return found ? { text: String(found.value), source: "file", from: found.source } : DEFAULT_SETTINGS.spring;
      };
      setS((p) => ({ ...p, spring: next(p.spring, h.spring_constant), sens: next(p.sens, h.sensitivity) }));
    }, () => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `active` omitted: headerKey is the metadata it sends
  }, [active?.id, headerKey]);

  const settingsKey = JSON.stringify([active?.id, fingerprint, z, defl, retract, s]);
  useEffect(() => {
    const mine = ++ticket.current; // also retires a run still in flight when nothing new can be run
    if (!active || active.pending || columns.length < 2) {
      setBusy(false);
      setError(null);
      return;
    }
    const handle = setTimeout(() => {
      setBusy(true);
      void (async () => {
        try {
          const picked = [z, defl, ...(retract === null ? [] : [retract]), ...(zr === null ? [] : [zr])];
          const got = await load(active.id, picked);
          const body = forceBody(s, got.columns[0]!, got.columns[1]!, retract === null ? null : got.columns[2]!, zr === null ? null : got.columns[3]!);
          if (typeof body === "string") throw new Error(body);
          const problem = retract === null ? null : retractUnitProblem(stated.defl, pickUnit(active.data, retract), s.deflUnit);
          if (problem) throw new Error(problem);
          const res = await forceAnalyze(body);
          if (mine === ticket.current) { setStored({ key: settingsKey, res }); setError(null); }
        } catch (e) {
          if (mine === ticket.current) { setStored(null); setError(e instanceof Error ? e.message : "force curve analysis failed"); }
        } finally {
          if (mine === ticket.current) setBusy(false);
        }
      })();
    }, 250);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settingsKey covers active, columns, picks and s; load is stable
  }, [settingsKey]);

  const result = stored && stored.key === settingsKey ? stored.res : null;
  const commit = useAnalysisCommit(result && active ? {
    producer: PRODUCER, sourceId: active.id, computedOn: fingerprint,
    xKey: z < 0 ? null : z,
    settings: { z, defl, retract, settings: JSON.stringify(s), ...Object.fromEntries(Object.entries(result.quantities).flatMap(([k, q]) => (q.value === null ? [] : [[k, q.value]]))) },
    status: "added the force curve",
    output: (source) => curveOutput(result, source.name),
  } : null);

  return {
    hasData: !!active && columns.length >= 2,
    columns, picks: { z, defl, retract, layout: picks.layout },
    setPicks: (p) => {
      // on a sheet whose lines keep their own Z, another deflection line brings its Z with it
      const metadata = active?.data.metadata;
      const followed = p.defl !== undefined && p.z === undefined && ownZ(metadata, columns, defl) === z ? ownZ(metadata, columns, p.defl) : null;
      const next = followed === null ? p : { ...p, z: followed };
      setPicksRaw((prev) => ({ ...prev, ...next }));
      if (p.layout) setS((prev) => ({ ...prev, layout: p.layout! }));
      // another column brings its own unit (followUnit); one that states none keeps a unit the picker lists
      if (active && next.z !== undefined && next.z !== z) {
        const unit = pickUnit(active.data, next.z);
        setS((prev) => ({ ...prev, zUnit: followUnit(unit, stated.z, prev.zUnit, Z_UNITS, knownUnit(prev.zUnit, Z_UNITS) || "nm") }));
      }
      if (active && next.defl !== undefined && next.defl !== defl) {
        const unit = pickUnit(active.data, next.defl);
        setS((prev) => ({ ...prev, deflUnit: followUnit(unit, stated.defl, prev.deflUnit, DEFL_UNITS, knownUnit(prev.deflUnit, DEFL_UNITS) || "V") }));
      }
    },
    s, set: (p) => setS((prev) => ({ ...prev, ...p })),
    header, busy, error, result,
    fileName: active?.name ?? "force curve",
    names: { z: label(z), defl: label(defl), retract: label(retract) || null },
    stated,
    addDisabledReason: commit.disabledReason,
    addToLibrary: () => { if (!commit.disabledReason) commit.commit(); },
  };
}

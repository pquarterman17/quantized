// Combine scans window: state hook. The picked datasets become rows; every
// change recomputes (debounced) through lib/transformCombine, the same compute
// the recorded step replays. Save commits one derived worksheet whose recipe
// recalculates when any source changes; Send also opens Reflectometry on it.

import { useEffect, useMemo, useRef, useState } from "react";

import type { CombineCurve } from "../../../lib/api/combineScans";
import { computeCombine, type CombineOptions } from "../../../lib/transformCombine";
import { commitTransformOutput } from "../../../store/commitTransformOutput";
import { useApp } from "../../../store/useApp";
import { buildParams, defaultOptions, initialRows, type Row } from "./combineModel";

export interface CombineState {
  rows: Row[];
  options: CombineOptions;
  curve: CombineCurve | null;
  notes: string[];
  error: string | null;
  busy: boolean;
  saving: boolean;
  xLabel: string;
  xUnit: string;
  setRow: (id: string, patch: Partial<Row>) => void;
  setOptions: (patch: Partial<CombineOptions>) => void;
  save: (sendToReflectometry: boolean) => Promise<void>;
}

export function useCombineScans(): CombineState {
  const datasets = useApp((s) => s.datasets);
  const selectedIds = useApp((s) => s.selectedIds);
  const activeId = useApp((s) => s.activeId);
  const resolveDatasets = useApp((s) => s.resolveDatasets);
  const setActive = useApp((s) => s.setActive);
  const setReflectivityOpen = useApp((s) => s.setReflectivityOpen);
  const picked = useMemo(() => {
    const ids = selectedIds.length ? selectedIds : activeId ? [activeId] : [];
    return ids.flatMap((id) => datasets.filter((d) => d.id === id));
    // The window lists what was selected when it opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [rows, setRows] = useState<Row[]>(() => initialRows(picked));
  const [options, setOpts] = useState<CombineOptions>(() => defaultOptions(picked[0]));
  const [curve, setCurve] = useState<CombineCurve | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const built = useMemo(() => buildParams(rows, options), [rows, options]);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    abort.current?.abort();
    if (!built) { setCurve(null); setError("Mark at least one dataset as a scan."); return; }
    const ctl = new AbortController();
    abort.current = ctl;
    const timer = setTimeout(() => {
      setBusy(true);
      void (async () => {
        try {
          const ids = [built.primaryId, ...built.params.with.map((r) => r.id)];
          const got = await resolveDatasets(ids);
          const inputs = ids.map((id) => {
            const d = got.find((g) => g.id === id);
            if (!d) throw new Error("a dataset is not available");
            return { name: d.name, data: d.data, errorRoles: d.errorRoles };
          });
          const r = await computeCombine(built.params, inputs, { signal: ctl.signal });
          if (ctl.signal.aborted) return;
          setCurve(r.curve); setNotes(r.warnings.map((w) => w.text)); setError(null);
        } catch (e) {
          if (ctl.signal.aborted) return;
          setCurve(null); setNotes([]);
          setError(e instanceof Error ? e.message : "could not combine");
        } finally {
          if (!ctl.signal.aborted) setBusy(false);
        }
      })();
    }, 300);
    return () => { clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);

  async function save(send: boolean): Promise<void> {
    if (!built) return;
    setSaving(true);
    try {
      const out = await commitTransformOutput(useApp.getState, built.params, built.primaryId);
      if (out && send) {
        setActive(out.id);
        setReflectivityOpen(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not save");
    } finally {
      setSaving(false);
    }
  }

  const first = picked.find((d) => d.id === built?.primaryId);
  return {
    rows, options, curve, notes, error, busy, saving,
    xLabel: String(first?.data.metadata["x_column_name"] ?? "x"),
    xUnit: String(first?.data.metadata["x_column_unit"] ?? ""),
    setRow: (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))),
    setOptions: (patch) => setOpts((o) => ({ ...o, ...patch })),
    save,
  };
}

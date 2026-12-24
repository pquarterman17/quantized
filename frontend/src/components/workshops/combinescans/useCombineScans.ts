// Combine scans window: state hook. The picked datasets become rows; every
// change recomputes (debounced) through lib/transformCombine, the same compute
// the recorded step replays. Until the new result arrives the one on show is
// marked out of date and Save is blocked. Save commits one derived worksheet
// whose recipe recalculates when any source changes; Send also opens
// Reflectometry on it.

import { useEffect, useMemo, useRef, useState } from "react";

import type { CombineCurve } from "../../../lib/api/combineScans";
import { measuredAnalysisData } from "../../../lib/measuredCut";
import { commonColumns, computeCombine, footprintMissing, type CombineInput, type CombineOptions } from "../../../lib/transformCombine";
import { commitTransformOutput } from "../../../store/commitTransformOutput";
import { useApp } from "../../../store/useApp";
import { buildParams, defaultChannels, defaultOptions, initialRows, type Row } from "./combineModel";

export interface CombineState {
  rows: Row[];
  options: CombineOptions;
  /** Every column the scans share (cross sections, detectors); `channels` are the ones joined. */
  columns: string[];
  channels: string[];
  curves: { label: string; curve: CombineCurve; yTitle: string }[];
  /** Which joined curve the plots show. */
  shown: number;
  notes: string[];
  error: string | null;
  /** The curve on show was made from the current inputs. */
  fresh: boolean;
  saving: boolean;
  missing: string;
  xLabel: string;
  xUnit: string;
  setRow: (id: string, patch: Partial<Row>) => void;
  setOptions: (patch: Partial<CombineOptions>) => void;
  setChannels: (c: string[]) => void;
  setShown: (i: number) => void;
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
  const columns = useMemo(
    () => commonColumns(picked.map((d): CombineInput => ({ name: d.name, data: d.data, errorRoles: d.errorRoles }))),
    [picked],
  );
  const [channels, setChannels] = useState<string[]>(() => defaultChannels(picked, columns));
  const [curves, setCurves] = useState<CombineState["curves"]>([]);
  const [shown, setShown] = useState(0);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [doneKey, setDoneKey] = useState("");
  const [saving, setSaving] = useState(false);
  const built = useMemo(() => buildParams(rows, options, channels), [rows, options, channels]);
  const key = useMemo(() => JSON.stringify(built), [built]);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    abort.current?.abort();
    if (!built) { setCurves([]); setError("Mark at least one dataset as a scan."); return; }
    const ctl = new AbortController();
    abort.current = ctl;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const ids = [built.primaryId, ...built.params.with.map((r) => r.id)];
          const got = await resolveDatasets(ids);
          const inputs = ids.map((id) => {
            const d = got.find((g) => g.id === id);
            if (!d) throw new Error("a dataset is not available");
            return { name: d.name, data: measuredAnalysisData(d) ?? d.data, errorRoles: d.errorRoles }; // the rows the commit reads (transformRun.rowsOf)
          });
          const r = await computeCombine(built.params, inputs, { signal: ctl.signal });
          if (ctl.signal.aborted) return;
          setCurves(r.curves); setNotes(r.warnings.map((w) => w.text)); setError(null); setDoneKey(key);
        } catch (e) {
          if (ctl.signal.aborted) return;
          setCurves([]); setNotes([]); setDoneKey("");
          setError(e instanceof Error ? e.message : "could not combine");
        }
      })();
    }, 300);
    return () => { clearTimeout(timer); ctl.abort(); };
    // `key` stands for `built`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  async function save(send: boolean): Promise<void> {
    if (!built || doneKey !== key) return;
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
    rows, options, columns, channels, curves, shown: Math.min(shown, Math.max(curves.length - 1, 0)), notes, error,
    fresh: doneKey === key && key !== "null", saving, missing: footprintMissing(options),
    xLabel: String(first?.data.metadata["x_column_name"] ?? "x"),
    xUnit: String(first?.data.metadata["x_column_unit"] ?? ""),
    setRow: (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))),
    setOptions: (patch) => setOpts((o) => ({ ...o, ...patch })),
    setChannels, setShown, save,
  };
}

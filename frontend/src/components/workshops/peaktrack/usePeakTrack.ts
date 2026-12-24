// Peak tracking — state hook. Picks the scans and the start position, runs
// /api/peaks/track over them in series order, and adds the positions table to
// the Library through the shared batch commit (reopenable).

import { useMemo, useState } from "react";

import { trackPeak, type TrackPeakResponse } from "../../../lib/api/seriesAnalysis";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { keysAcross, metaValue, pathFromId, pathId, pathLabel } from "../../../lib/metadataKeys";
import { parseQuantity } from "../../../lib/metadataCleanup";
import { commitBatchTable } from "../../../store/commitBatchTable";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { integrateChannels, seriesFor, seriesXKey } from "../peaks/batchIntegrate";
import { seedChoice, seedNumber, useReopenSeed } from "../resultcommit/useReopenSession";
import { afterCommit } from "../workbench/afterCommit";
import { datasetsInputsToken } from "../workbench/inputsKey";
import { useLatestRun } from "../workbench/useLatestRun";
import { useRunStamp } from "../workbench/useRunStamp";
import { autoWindow, defaultSeed, orderScans, trackStruct, type OrderedScan, type Scan } from "./peakTrack";

export const PEAK_TRACK_PRODUCER = { id: "peak-track", label: "Peak tracking", version: 1 } as const;

interface Run {
  scans: OrderedScan[];
  res: TrackPeakResponse;
  unit: string;
  seriesLabel: string;
  settings: Record<string, unknown>;
  fps: Map<string, string>;
  xKeys: Record<string, number | null | undefined>;
  skipped: string[];
}

export function usePeakTrack() {
  const active = useActiveDataset();
  const seed = useReopenSeed(PEAK_TRACK_PRODUCER.id, active?.id);
  const datasets = useApp((s) => s.datasets);
  const selectedIds = useApp((s) => s.selectedIds);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const resolveDataset = useApp((s) => s.resolveDataset);

  const [pickedRaw, setPicked] = useState<string[]>(() =>
    seed ? [...seed.sourceIds] : selectedIds.length > 1 ? [...selectedIds] : datasets.map((d) => d.id));
  // Library order is the series order unless a metadata field sorts it.
  const picked = useMemo(() => datasets.filter((d) => pickedRaw.includes(d.id)).map((d) => d.id), [pickedRaw, datasets]);
  const channels = useMemo(() => integrateChannels(active, xKey, yKeys, seriesOrder), [active, xKey, yKeys, seriesOrder]);

  const fields = useMemo(
    () => keysAcross(datasets.filter((d) => picked.includes(d.id))).filter((f) => f.ids.some((id) => {
      const v = metaValue(datasets.find((d) => d.id === id)?.data.metadata, f.path);
      return v !== undefined && !("error" in parseQuantity(v));
    })),
    [datasets, picked],
  );
  const recorded = seed?.settings;
  const [orderBy, setOrderBy] = useState(() => (typeof recorded?.["orderBy"] === "string" ? recorded["orderBy"] : ""));
  const [seedText, setSeedText] = useState<string | null>(() => (recorded ? String(seedNumber(recorded["seed"], 0)) : null));
  const [windowText, setWindowText] = useState<string | null>(() => (recorded ? String(seedNumber(recorded["window"], 0)) : null));
  const [shape, setShape] = useState(() => seedChoice(recorded?.["shape"], ["gaussian", "lorentzian"] as const, "gaussian"));
  const [baseline, setBaseline] = useState(() => seedChoice(recorded?.["baseline"], ["none", "linear"] as const, "linear"));
  const [follow, setFollow] = useState(() => recorded?.["follow"] !== false);
  const [minHeight, setMinHeight] = useState(() => String(recorded ? seedNumber(recorded["minHeight"], 0) : 0));

  // Defaults read from the first scan in series order.
  const defaults = useMemo(() => {
    if (!channels) return null;
    const field = orderBy ? pathFromId(orderBy) : null;
    const listed = datasets.filter((d) => picked.includes(d.id))
      .map((d) => ({ id: d.id, name: d.name, x: [] as number[], y: [] as number[], meta: d.data.metadata ?? {} }));
    const first = orderScans(listed, field).ordered[0];
    const ds = datasets.find((d) => d.id === first?.id);
    if (!ds || ds.pending) return null;
    try {
      const s = seriesFor(ds, channels);
      return { seed: defaultSeed(s.x, s.y), window: autoWindow(s.x) };
    } catch {
      return null;
    }
  }, [channels, datasets, picked, orderBy]);

  const seedValue = seedText ?? (defaults?.seed != null ? String(defaults.seed) : "");
  const windowValue = windowText ?? (defaults ? String(defaults.window) : "0");
  const num = (t: string) => (t.trim() === "" ? Number.NaN : Number(t));

  const block = !channels
    ? "Select a dataset with a plotted Y column: that column is tracked, by name, in every scan."
    : picked.length === 0 ? "Pick at least one dataset."
      : !Number.isFinite(num(seedValue)) ? "Enter the starting position."
        : !(num(windowValue) >= 0) ? "The window must be 0 (automatic) or a positive number."
          : !Number.isFinite(num(minHeight)) ? "The minimum height must be a number."
            : null;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const stamp = useRunStamp(JSON.stringify([
    picked, orderBy, seedValue, windowValue, shape, baseline, follow, minHeight, xKey, yKeys, seriesOrder,
    datasetsInputsToken(picked, datasets),
  ]));
  const begin = useLatestRun("peak-track");

  const start = async () => {
    if (block || busy || !channels) return;
    const current = begin();
    setBusy(true);
    setError(null);
    try {
      const scans: Scan[] = [];
      const fps = new Map<string, string>();
      const xKeys: Run["xKeys"] = {};
      const skipped: string[] = [];
      const hadPending = datasets.some((d) => picked.includes(d.id) && d.pending);
      for (const id of picked) {
        const name = datasets.find((d) => d.id === id)?.name ?? id;
        try {
          const ds = await resolveDataset(id);
          if (!ds) throw new Error("the dataset is no longer available");
          const s = seriesFor(ds, channels);
          scans.push({ id, name, x: s.x, y: s.y, meta: ds.data.metadata ?? {} });
          fps.set(id, analysisDataFingerprint(ds));
          xKeys[id] = seriesXKey(ds, channels);
        } catch (e) {
          skipped.push(`${name}: ${e instanceof Error ? e.message : "could not be read"}`);
        }
        if (!current()) return;
      }
      if (hadPending) await afterCommit();
      if (!current()) return;
      const launchKey = stamp.launchKey();
      const field = orderBy ? pathFromId(orderBy) : null;
      const { ordered, unit, left } = orderScans(scans, field);
      if (ordered.length === 0) throw new Error([...skipped, ...left].join("; ") || "no scan could be read");
      const settings = {
        orderBy, seed: num(seedValue), window: num(windowValue), shape, baseline, follow, minHeight: num(minHeight),
      };
      const res = await trackPeak({
        series: ordered.map((s) => ({ x: s.x, y: s.y })),
        seed_position: settings.seed, window: settings.window, shape, baseline, follow, min_height: settings.minHeight,
      });
      if (!current()) return;
      stamp.record(launchKey);
      setRun({
        scans: ordered, res, unit, settings, fps, xKeys, skipped: [...skipped, ...left],
        seriesLabel: field ? pathLabel(field) : "Scan #",
      });
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : "peak tracking failed");
    } finally {
      if (current()) setBusy(false);
    }
  };

  const units = (ds: typeof active) => {
    const at = (i: number | null | undefined) => (i == null || i < 0 ? "" : ds?.data.units[i] ?? "");
    const x = channels?.xLabel == null ? String(ds?.data.metadata?.["x_column_unit"] ?? "") : at(ds?.data.labels.indexOf(channels.xLabel));
    return { x, y: at(ds?.data.labels.indexOf(channels?.yLabel ?? "")) };
  };
  const { x: xUnit, y: yUnit } = units(active);
  const xName = channels?.xLabel ?? String(active?.data.metadata?.["x_column_name"] ?? "X");

  const save = () => {
    if (!run || stamp.stale || !channels) return;
    const data = trackStruct(run.scans, run.res, {
      xLabel: xName, xUnit, yUnit,
      seriesLabel: run.seriesLabel, seriesUnit: run.unit, settings: run.settings,
    });
    commitBatchTable({
      producer: PEAK_TRACK_PRODUCER,
      sources: run.scans.map((s) => ({ id: s.id, computedOn: run.fps.get(s.id)! })),
      settings: run.settings as Record<string, number | string | boolean>,
      reopenExtra: { channels },
      xKey: run.xKeys,
      name: `Peak track ${channels.yLabel} near ${run.settings["seed"] as number} (${run.scans.length} scans)`,
      data,
    });
  };

  return {
    datasets, picked, setPicked,
    togglePicked: (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])),
    channels, xName, xUnit, yUnit,
    fields: fields.map((f) => ({ value: pathId(f.path), label: f.label })),
    orderBy, setOrderBy,
    seedValue, setSeedText, windowValue, setWindowText, minHeight, setMinHeight,
    shape, setShape, baseline, setBaseline, follow, setFollow,
    block, busy, error, run, stale: run !== null && stamp.stale, start, save,
  };
}

export type PeakTrackState = ReturnType<typeof usePeakTrack>;

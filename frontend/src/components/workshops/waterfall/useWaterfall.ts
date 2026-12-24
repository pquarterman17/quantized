// Waterfall workshop — state hook. Stacks one channel across the chosen datasets
// (defaults to the current multi-selection, else the whole library) and exports a
// consolidated CSV with or without the offset baked in. Pure math lives in
// lib/waterfall.ts; this hook just holds the controls + derives the traces.

import { useEffect, useMemo, useState } from "react";

import { csvBlob } from "../../../lib/csvCell";
import { saveBlob } from "../../../lib/download";
import {
  alignToUnionX,
  autoSpacing,
  buildWaterfall,
  commonChannels,
  extractSeries,
  waterfallToCSV,
  type OffsetMode,
  type WaterfallOptions,
  type WaterfallSeries,
} from "../../../lib/waterfall";
import type { DataStruct, Dataset } from "../../../lib/types";
import { measuredCut } from "../../../lib/measuredCut";
import { nameSlots } from "../../../lib/measurementSlots";
import { analysisData } from "../../../lib/rowstate";
import { withUnit } from "../../../lib/unitDisplay";
import { useApp } from "../../../store/useApp";
import { noCommonChannelNote, unstackableReason } from "./waterfallSheets";

export interface WaterfallState {
  /** Every library dataset, with an `included` flag (the stacked set). */
  datasets: { id: string; name: string; included: boolean; /** Why it cannot be stacked (shown, not ticked), or null. */ blocked: string | null }[];
  channels: string[];
  channel: string;
  autoSpace: boolean;
  spacing: number; // resolved step actually used (auto or manual)
  manualSpacing: number;
  mode: OffsetMode;
  reverse: boolean;
  logY: boolean;
  /** Offset-applied, union-aligned data for rendering: x + one y column per trace. */
  aligned: { x: number[]; ys: (number | null)[][] };
  traceLabels: string[];
  /** The included datasets' raw channel series (no offset), for the 3-D section. */
  series: WaterfallSeries[];
  /** Axis labels with units for a figure of the stack ("H (T)", "M (emu)"). */
  xLabel: string;
  zLabel: string;
  /** The stacked sheets are all drawn high-to-low (an IR wavenumber axis): the preview follows. */
  xReversed: boolean;
  count: number; // number of included datasets
  /** Which ticked sheets break the shared channel, in words ("" when they share one). */
  noChannelNote: string;
  setIncluded: (id: string, on: boolean) => void;
  setChannel: (c: string) => void;
  setAutoSpace: (on: boolean) => void;
  setManualSpacing: (v: number) => void;
  setMode: (m: OffsetMode) => void;
  setReverse: (on: boolean) => void;
  setLogY: (on: boolean) => void;
  exportCSV: (baked: boolean) => Promise<void>;
}

/** The rows the plot draws `channel` from: excluded and filtered rows out, and a SIMS element's own measured rows only. */
function drawnRows(d: Dataset, channel: string): DataStruct {
  const view = analysisData(d) ?? d.data;
  const c = d.data.labels.indexOf(channel);
  return c < 0 ? view : measuredCut(d, view, [c]).data;
}

/** One series per dataset; the files of one measurement (refl1d .datA to .datD) share a slot, so they share a step, on screen and in the baked CSV. */
function stackSeries(sets: readonly Dataset[], channel: string): WaterfallSeries[] {
  const slots = nameSlots(sets.map((d) => ({ name: d.name, pol: typeof d.data.metadata?.polarization === "string" ? d.data.metadata.polarization : undefined })));
  return sets.map((d, i) => ({ ...extractSeries(drawnRows(d, channel), d.id, d.name, channel), slot: slots[i] }));
}

export function useWaterfall(): WaterfallState {
  const datasets = useApp((s) => s.datasets);
  const selectedIds = useApp((s) => s.selectedIds);
  const setStatus = useApp((s) => s.setStatus);

  // Default the stacked set to the multi-selection (if ≥2), else the whole library.
  const [excluded, setExcluded] = useState<Set<string>>(() => {
    if (selectedIds.length >= 2) {
      return new Set(datasets.filter((d) => !selectedIds.includes(d.id)).map((d) => d.id));
    }
    return new Set();
  });

  // R9 code-review F2: memoized (not a bare `.filter()`) — `included` feeds
  // the `channels`/`series` memos below (transitively, `traces`/`aligned`
  // too), and a fresh array identity on every render was defeating that
  // ENTIRE memo chain regardless of their own deps — exactly the failure
  // mode the `opts`-exclusion comment on `traces` below assumes doesn't
  // happen upstream.
  const included = useMemo(
    () => datasets.filter((d) => !excluded.has(d.id) && unstackableReason(d) === null),
    [datasets, excluded],
  );

  // The waterfall stack is a render path #38's original audit missed
  // (PlotStage/WindowCanvas/useMultiPanelStage/WorksheetPane were wired, this
  // wasn't) — trigger the fetch for every included-but-pending dataset so the
  // stack converges on full data instead of silently stacking previews.
  // ensureBookData is single-flight/idempotent, so re-checking on every
  // datasets/excluded change is harmless.
  useEffect(() => {
    for (const d of datasets) {
      if (!excluded.has(d.id) && unstackableReason(d) === null && d.pending) useApp.getState().ensureBookData(d.id);
    }
  }, [datasets, excluded]);

  const channels = useMemo(() => commonChannels(included.map((d) => d.data)), [included]);
  const [channel, setChannelRaw] = useState(channels[0] ?? "");
  const [autoSpace, setAutoSpace] = useState(true);
  const [manualSpacing, setManualSpacing] = useState(1);
  const [mode, setMode] = useState<OffsetMode>("add");
  const [reverse, setReverse] = useState(false);
  const [logY, setLogY] = useState(false);

  // Keep the channel valid as the included set changes.
  const activeChannel = channels.includes(channel) ? channel : (channels[0] ?? "");

  const series = useMemo(
    () =>
      activeChannel ? stackSeries(included, activeChannel) : [],
    [included, activeChannel],
  );

  const resolvedSpacing = autoSpace ? autoSpacing(series.map((s) => s.range)) : manualSpacing;
  // `opts` is a fresh object literal every render, built from EXACTLY
  // `resolvedSpacing`/`mode`/`reverse` (nothing else) — those three are
  // already the memo's real deps below, so listing `opts` itself would only
  // add a dependency that's referentially new every render (defeating the
  // memo) without changing what it actually depends on (R9).
  const opts: WaterfallOptions = { spacing: resolvedSpacing, mode, reverse };

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `opts` deliberately excluded, see comment above.
  const traces = useMemo(() => buildWaterfall(series, opts), [series, resolvedSpacing, mode, reverse]);
  const aligned = useMemo(() => alignToUnionX(traces), [traces]);

  const first = included[0]?.data;
  const xName = String(first?.metadata["x_column_long"] || first?.metadata["x_column_name"] || "x");
  const xUnit = first?.metadata["x_column_unit"];
  const xLabel = withUnit(xName, typeof xUnit === "string" ? xUnit : "");
  const ci = first ? first.labels.indexOf(activeChannel) : -1;
  const xReversed = included.length > 0 && included.every((d) => d.data.metadata?.x_reversed === true);
  const zLabel = first && ci >= 0 ? withUnit(activeChannel, first.units[ci]) : activeChannel;

  const setIncluded = (id: string, on: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });

  const exportCSV = async (baked: boolean): Promise<void> => {
    if (series.length === 0) {
      setStatus("waterfall: no datasets to export");
      return;
    }
    // #38 deferred edge: the stacked set defaults to the WHOLE library —
    // resolve every included dataset's full data first (bounded concurrency)
    // rather than silently exporting previews for the never-activated ones.
    // The buttons fire `void exportCSV()`: a rejected resolve must land in the
    // status line or it is invisible (silent-failure audit 2026-10-01).
    let resolved: Dataset[];
    try {
      resolved = await useApp.getState().resolveDatasets(included.map((d) => d.id));
    } catch (e) {
      setStatus(`waterfall export failed: ${e instanceof Error ? e.message : "error"}`, "danger");
      return;
    }
    const resolvedSeries = activeChannel ? stackSeries(resolved, activeChannel) : [];
    const csv = waterfallToCSV(resolvedSeries, opts, activeChannel, baked);
    const tag = baked ? "offset" : "raw";
    saveBlob(csvBlob(csv), `waterfall_${activeChannel}_${tag}.csv`);
    setStatus(`exported waterfall CSV (${baked ? "with" : "without"} offset) — ${resolvedSeries.length} datasets`);
  };

  return {
    datasets: datasets.map((d) => {
      const blocked = unstackableReason(d);
      return { id: d.id, name: d.name, included: !blocked && !excluded.has(d.id), blocked };
    }),
    channels,
    channel: activeChannel,
    autoSpace,
    spacing: resolvedSpacing,
    manualSpacing,
    mode,
    reverse,
    logY,
    aligned,
    traceLabels: traces.map((t) => t.label),
    series,
    xLabel,
    zLabel,
    xReversed,
    count: included.length,
    noChannelNote: channels.length === 0 ? noCommonChannelNote(included) : "",
    setIncluded,
    setChannel: setChannelRaw,
    setAutoSpace,
    setManualSpacing,
    setMode,
    setReverse,
    setLogY,
    exportCSV,
  };
}

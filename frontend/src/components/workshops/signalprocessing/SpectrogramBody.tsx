// Signal Processing, Spectrogram: a short-time Fourier transform of ONE signal
// column, previewed as a heat map and added as a map worksheet (X = segment
// centre, Y = frequency, Z = the scaled spectrum) through the shared analysis
// commit contract. Rendered by SignalProcessingPanel in place of the
// recipe-based operations. Form model: spectrogramModel.ts; run: useSpectrogramRun.ts.

import { useEffect, useMemo, useRef, useState } from "react";

import { analysisData, droppedRows } from "../../../lib/rowstate";
import { xUnitOf } from "../../../lib/transformResample";
import type { Dataset } from "../../../lib/types";
import { spectrogramSeed, SPECTROGRAM_REOPEN_TOOL } from "../../../lib/spectrogramReopenSeed";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenSeed, useSeedHold } from "../resultcommit/useReopenSession";
import { WorkbenchActions, WorkbenchMessage, WorkbenchPreviewFrame } from "../workbench/WorkbenchParts";
import SignalOperationPicker from "./SignalOperationPicker";
import SignalRangeFields, { xExtent } from "./SignalRangeFields";
import SignalSaveRecipeButton from "./SignalSaveRecipeButton";
import { rangeNoteFor } from "./signalRangeNote";
import { spacingErrorWithCause } from "./signalSpacingHint";
import SpectrogramPreview from "./SpectrogramPreview";
import { measuredChannels } from "./signalProcessingModel";
import {
  DEFAULT_SPECTROGRAM_FORM,
  SPECTROGRAM_SCALINGS,
  SPECTROGRAM_WINDOWS,
  spectrogramParams,
  spectrogramTransformParams,
  type SpectrogramDetrend,
  type SpectrogramForm,
  type SpectrogramScaling,
  type SpectrogramWindow,
} from "./spectrogramModel";
import { useSpectrogramRun } from "./useSpectrogramRun";
import { useSignalRange } from "./useSignalRange";
import { SPECTRAL_NEED, signalRangeParse, type SignalRange } from "../../../lib/signalRange";
import { fmtInt } from "../../../lib/locale";

export default function SpectrogramBody({ active, onPick, onClose }: {
  active: Dataset;
  onPick: (operation: string) => void;
  onClose: () => void;
}) {
  const plotted = useApp((s) => s.yKeys);
  const available = useMemo(() => measuredChannels(active), [active]);
  // "Open in Signal Processing" from a Spectrogram result: start from the recorded request (the opener proved the
  // signal column is still where it was); the range reset below leaves it alone until the worksheet changes.
  const reopened = useReopenSeed(SPECTROGRAM_REOPEN_TOOL, active.id, true);
  const [seed] = useState(() => spectrogramSeed(reopened?.settings));
  const holdSeed = useSeedHold(!!seed, [active.id]);
  const [channel, setChannel] = useState<number | null>(seed?.channel ?? null);
  const [form, setForm] = useState<SpectrogramForm>(seed ? {
    window: seed.window, segmentLen: String(seed.segmentLen), overlapPct: String(seed.overlapPct), scaling: seed.scaling,
    detrend: seed.detrend, resample: seed.resample, useRange: seed.range !== null,
    xMin: seed.range ? String(seed.range.xMin) : "", xMax: seed.range ? String(seed.range.xMax) : "",
  } : DEFAULT_SPECTROGRAM_FORM);
  const set = (patch: Partial<SpectrogramForm>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    // Keep the user's pick while it is still a measured column; seed it only when there is none.
    setChannel((current) => (current !== null && available.includes(current)
      ? current
      : (plotted ?? []).find((c) => available.includes(c)) ?? available[0] ?? null));
  }, [available, plotted]);

  // The window's shared subset range (mounted by the panel); a reopened result puts its recorded range back, and a
  // recorded range that no longer fits is refused by the range predicate, never run on the whole data.
  const sr = useSignalRange(active, Math.max(SPECTRAL_NEED, Number(form.segmentLen) || 0));
  const [saved, savedError] = useMemo((): [SignalRange | undefined, string] => {
    try { return [signalRangeParse(reopened?.settings.fitRange), ""]; } catch (e) { return [undefined, `The saved result's ${e instanceof Error ? e.message.replace(/^The recorded /, "") : "range is not valid"}`]; }
  }, [reopened]);
  const restored = useRef(false);
  useEffect(() => {
    if (saved && sr.ready && !restored.current) { restored.current = true; sr.restore(saved); }
  }, [saved, sr.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const source = sr.ranged?.input ?? analysisData(active) ?? active.data;
  // Seed the range from the data extent when the worksheet changes, or while the range is off;
  // never overwrite a range the user has ticked on when only the data's identity changed.
  const seededFor = useRef<string | null>(null);
  useEffect(() => {
    const extent = xExtent(active.data.time);
    if (!extent) return;
    if (holdSeed()) { seededFor.current = active.id; return; } // a reopen's recorded range, not the data extent
    const changed = seededFor.current !== active.id;
    seededFor.current = active.id;
    setForm((f) => (changed || !f.useRange ? { ...f, ...extent } : f));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- holdSeed reads a ref; the effect is keyed by the worksheet
  }, [active.id, active.data.time]);
  const params = useMemo(
    () => spectrogramParams(form, channel, source.time.length, source.time, channel === null ? undefined : source.values.map((row) => row[channel])),
    [form, channel, source],
  );
  const run = useSpectrogramRun(active, params, sr.ranged && sr.range ? { input: sr.ranged.input, range: sr.range } : null);
  const validation = active.pending ? "Wait for the full dataset to load." : savedError || sr.refusal || (typeof params === "string" ? params : "");
  const dropped = droppedRows(active).size;
  // An uneven X that excluded or filtered rows opened says so (the Spectrogram always reads the analysis view, so only resampling is offered).
  const spacingError = spacingErrorWithCause(run.error, active, false, { resampleLabel: `Resample an uneven ${xUnitOf(active.data) ? `${xUnitOf(active.data)} ` : ""}axis onto an even grid`, offersAllRows: false });
  const rangeNote = rangeNoteFor(source.time, form);
  const xUnit = xUnitOf(active.data);
  const add = () => {
    const outcome = run.add();
    if (outcome && outcome.kind !== "refused") onClose();
  };

  return (
    <>
      <ReopenBanner tool={SPECTROGRAM_REOPEN_TOOL} />
      <SignalOperationPicker value="spectrogram" onChange={onPick} />
      <label className="qz-signal-field">Signal column
        <Select
          value={channel === null ? "" : String(channel)}
          onChange={(event) => setChannel(Number(event.target.value))}
          options={available.map((c) => ({ value: String(c), label: active.data.labels[c] ?? `Column ${c + 1}` }))}
        />
      </label>
      <div className="qz-spectral-controls">
        <label>Window
          <Select value={form.window} onChange={(event) => set({ window: event.target.value as SpectrogramWindow })} options={SPECTROGRAM_WINDOWS} />
        </label>
        <label>Scaling
          <Select value={form.scaling} onChange={(event) => set({ scaling: event.target.value as SpectrogramScaling })} options={SPECTROGRAM_SCALINGS} />
        </label>
        <label>Segment length (rows)
          <NumberField min={8} step={1} value={form.segmentLen} onChange={(segmentLen) => set({ segmentLen })} aria-label="Segment length" />
        </label>
        <label>Overlap (%)
          <NumberField min={0} max={99} step={5} value={form.overlapPct} onChange={(overlapPct) => set({ overlapPct })} aria-label="Overlap" />
        </label>
        <label>Detrend each segment
          <Select value={form.detrend} onChange={(event) => set({ detrend: event.target.value as SpectrogramDetrend })} options={[
            { value: "mean", label: "Remove mean" },
            { value: "linear", label: "Remove line" },
            { value: "none", label: "None" },
          ]} />
        </label>
        <Checkbox checked={form.resample} onChange={(resample) => set({ resample })}>
          Resample an uneven {xUnit ? `${xUnit} ` : ""}axis onto an even grid
        </Checkbox>
        <div className="qz-signal-note">
          Frequency is in cycles per {xUnit || "X unit"}. The X axis must be evenly spaced unless resampling is on.
        </div>
      </div>
      <SignalRangeFields value={form} onChange={set} />
      <WorkbenchPreviewFrame loading={run.loading}>
        {run.result ? <SpectrogramPreview data={run.result} /> : <div className="qz-signal-note">No preview yet.</div>}
      </WorkbenchPreviewFrame>
      <div className="qz-signal-note">
        Reads the {fmtInt(source.time.length)} included rows in their original order
        {dropped ? ` (${fmtInt(dropped)} excluded or filtered rows are left out)` : ""}; the source is never overwritten.
        {rangeNote && <> {rangeNote}</>}
        Add creates a map worksheet you can open in the Map tab.
      </div>
      <WorkbenchMessage refusal={validation} error={spacingError} />
      <WorkbenchActions
        onCancel={onClose}
        commitLabel={run.commit.replacing ? `Replace “${run.commit.replacing}”` : "Add as map worksheet"}
        busyLabel="Adding…"
        busy={false}
        disabledReason={validation || spacingError || (!run.result ? "Waiting for the live preview…" : run.commit.disabledReason)}
        onCommit={add}
      >
        <SignalSaveRecipeButton
          dataset={active}
          params={typeof params === "object" ? { ...spectrogramTransformParams(params), ...(sr.range ? { fitRange: sr.range } : {}) } : null}
          defaultName={`Spectrogram · ${channel === null ? active.name : active.data.labels[channel] ?? active.name}`}
          disabledReason={validation}
        />
      </WorkbenchActions>
    </>
  );
}

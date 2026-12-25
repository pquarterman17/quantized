// Signal Processing, filter side: median / despike / LOWESS / convolve /
// deconvolve / Hilbert / inverse FFT. Rendered by SignalProcessingPanel in place
// of the recipe-based operations when one of these is picked. The result is an
// ordinary recorded `sigop` transform (a new dataset + a pipeline step), not a
// linked recipe worksheet. Thin: the form model is `sigopModel.ts`, the
// preview/commit is `useSigopRun.ts`, the maths is the backend.

import { useEffect, useMemo, useRef, useState } from "react";

import { analysisData, droppedRows } from "../../../lib/rowstate";
import { xUnitOf } from "../../../lib/transformResample";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { WorkbenchActions, WorkbenchMessage, WorkbenchPreviewFrame } from "../workbench/WorkbenchParts";
import SignalChannelInputs from "./SignalChannelInputs";
import SignalOperationPicker from "./SignalOperationPicker";
import SigopFields from "./SigopFields";
import SignalPreview from "./SignalPreview";
import { measuredChannels } from "./signalProcessingModel";
import SignalRangeFields, { xExtent } from "./SignalRangeFields";
import SignalSaveRecipeButton from "./SignalSaveRecipeButton";
import { rangeNoteFor } from "./signalRangeNote";
import {
  DEFAULT_SIGOP_FORM,
  FILTERS_WITH_RANGE,
  SIGOP_FILTER_OPTIONS,
  sigopParamsFromForm,
  spectrumChannels,
  type SigopFilterMethod,
  type SigopForm,
} from "./sigopModel";
import { useSigopRun } from "./useSigopRun";
import { useSignalRange } from "./useSignalRange";
import { ROW_KEEPING_SIGOP, SPECTRAL_NEED } from "../../../lib/signalRange";
import { fmtInt } from "../../../lib/locale";
import { EXTRA_NEW_AXIS } from "./sigopExtrasModel";
import ScalogramPreview, { scalogramShape } from "./ScalogramPreview";
import { WAVELET_NEW_AXIS, isWaveletMethod } from "./sigopWaveletModel";
import { useWaveletsStatus } from "./useWaveletsStatus";

export default function SigopBody({ active, method, onPick, onClose }: {
  active: Dataset;
  method: SigopFilterMethod;
  onPick: (operation: string) => void;
  onClose: () => void;
}) {
  const plotted = useApp((s) => s.yKeys);
  const available = useMemo(() => measuredChannels(active), [active]);
  const [channels, setChannels] = useState<number[]>([]);
  const [form, setForm] = useState<SigopForm>(DEFAULT_SIGOP_FORM);
  const set = (patch: Partial<SigopForm>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const picked = (plotted ?? []).filter((c) => available.includes(c));
    setChannels(picked.length ? picked : available.slice(0, 1));
  }, [available, plotted]);

  const labels = active.data.labels;
  useEffect(() => {
    const spec = spectrumChannels(labels);
    setForm((f) => ({ ...f, magnitudeChannel: spec.magnitude, phaseChannel: spec.phase }));
  }, [labels]);

  // The X range starts at the worksheet's own extent (the main panel does the same).
  // Seed on a new worksheet, or while the range is off; never overwrite a ticked range.
  const seededFor = useRef<string | null>(null);
  useEffect(() => {
    const extent = xExtent(active.data.time);
    if (!extent) return;
    const changed = seededFor.current !== active.id;
    seededFor.current = active.id;
    setForm((f) => (changed || !f.useRange ? { ...f, ...extent } : f));
  }, [active.id, active.data.time]);

  const ranged = (FILTERS_WITH_RANGE as readonly string[]).includes(method);
  const sr = useSignalRange(active, SPECTRAL_NEED); // the window's shared subset range (mounted by the panel)
  const built = useMemo(() => {
    const made = sigopParamsFromForm(method, form, channels);
    if (typeof made === "string" || !sr.range) return made;
    return sr.refusal ? sr.refusal : { ...made, fitRange: sr.range };
  }, [method, form, channels, sr.range, sr.refusal]);
  // The wavelet methods need the optional PyWavelets extra: when the server says it is
  // missing, the method is refused here with the install instruction (no preview, no Create).
  const wavelets = useWaveletsStatus(isWaveletMethod(method));
  const params = isWaveletMethod(method) && wavelets && !wavelets.available ? wavelets.reason : built;
  const run = useSigopRun(active.pending ? null : active, params);
  const validation = active.pending ? "Wait for the full dataset to load." : typeof params === "string" ? params : "";
  const source = sr.ranged?.input ?? analysisData(active) ?? active.data; // the rows the filter reads
  const shown = sr.ranged && ROW_KEEPING_SIGOP.has(method) ? sr.ranged.base : source; // a row-keeping result sits on the whole view
  const channel = method === "ifft" ? form.magnitudeChannel : channels[0] ?? available[0] ?? 0;
  const flagged = useMemo(
    () => (run.result && run.result.rowsIn === source.time.length ? run.result.flagged[String(channel)] ?? [] : []).flatMap((row) => {
      const y = source.values[row]?.[channel];
      return typeof y === "number" ? [[source.time[row], y] as const] : [];
    }),
    [run.result, source, channel],
  );
  const flaggedTotal = Object.values(run.result?.flagged ?? {}).reduce((n, rows) => n + rows.length, 0);
  const dropped = droppedRows(active).size;
  const create = async () => {
    if (await run.commit()) onClose();
  };
  const problem = validation || run.error;
  const rangeNote = rangeNoteFor(source.time, form);

  return (
    <>
      <SignalOperationPicker value={method} onChange={onPick} />
      {method !== "ifft" && <SignalChannelInputs dataset={active} available={available} channels={channels} setChannels={setChannels} />}
      <div className="qz-signal-smooth">
        <SigopFields method={method} form={form} set={set} dataset={active} xUnit={xUnitOf(active.data)} />
      </div>
      {ranged && <SignalRangeFields value={form} onChange={set} />}
      <WorkbenchPreviewFrame loading={run.loading}>
        {run.result && scalogramShape(run.result.data) ? <ScalogramPreview data={run.result.data} /> : (
          <SignalPreview
            source={shown}
            result={run.result?.data ?? null}
            channel={channel}
            resultChannel={0}
            showOriginal={method !== "ifft" && !EXTRA_NEW_AXIS.includes(method) && !WAVELET_NEW_AXIS.includes(method)}
            flagged={flagged}
          />
        )}
        {run.result && run.result.warnings.length > 0 && isWaveletMethod(method) && (
          <ul className="qz-signal-note" aria-label="Wavelet notes">
            {run.result.warnings.map((w) => <li key={w.text}>{w.text}</li>)}
          </ul>
        )}
      </WorkbenchPreviewFrame>
      {method === "despike" && run.result && (
        <div className="qz-signal-note" aria-live="polite">
          {flaggedTotal === 0
            ? "No spikes found at this threshold."
            : `${flaggedTotal} spike point${flaggedTotal === 1 ? "" : "s"} flagged (circled) and replaced by interpolation.`}
        </div>
      )}
      <div className="qz-signal-note">
        Reads the {fmtInt(source.time.length)} included rows in their original order
        {dropped ? ` (${fmtInt(dropped)} excluded or filtered rows are left out)` : ""}; the source is never overwritten.
        {ranged && rangeNote && <> {rangeNote}</>}
      </div>
      <WorkbenchMessage refusal={validation} error={run.error} />
      <WorkbenchActions
        onCancel={run.abort}
        commitLabel="Create worksheet"
        busyLabel="Creating…"
        busy={run.busy}
        shownReason={validation || run.error}
        disabledReason={problem || (!run.result ? "Waiting for the live preview…" : null)}
        onCommit={() => void create()}
      >
        <SignalSaveRecipeButton
          dataset={active}
          params={typeof params === "object" ? params : null}
          defaultName={`${SIGOP_FILTER_OPTIONS.find((o) => o.value === method)?.label ?? method} · ${active.data.labels[channels[0] ?? 0] ?? active.name}`}
          disabledReason={validation}
        />
      </WorkbenchActions>
    </>
  );
}

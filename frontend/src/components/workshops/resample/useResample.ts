// Resample / align workshop — state hook (audit P2.5, "previewed
// align/interpolate"). The pick (one or more datasets) and the target grid are
// previewed LIVE through the same `computeResample` the commit and the
// pipeline replay use (lib/transformResample.ts): every picked dataset is
// resampled by the backend (debounced), and the result, the row counts and
// the warnings are shown before anything is created. Nothing is added to the
// workspace until "Create"; the commit then runs one recorded `resample`
// transform per dataset through lib/transformRun (one replayable pipeline
// step and one safe undo entry each; provenance and warnings stamped into
// the metadata).
//
// Aligning several datasets to a common grid = pick them all with one grid
// (fixed points/step/range, or "match" one dataset's x — that dataset is the
// grid and is not itself resampled). An x unit mismatch keeps Create disabled
// until the explicit acknowledgment for THIS pick and grid is ticked.

import { useEffect, useMemo, useRef, useState } from "react";

import { useAckForKey, tokenOf } from "../../../lib/previewKey";
import { BatchSkip, runSequentialBatch, type BatchProgress, type BatchResult } from "../../../lib/sequentialBatch";
import {
  computeResampleRanged,
  resampleSource,
  xUnitConflict,
  type ResampleComputed,
  type ResampleParams,
} from "../../../lib/transformResample";
import { needsConfirm, type TransformWarning } from "../../../lib/transformWarnings";
import type { Dataset } from "../../../lib/types";
import { useResampleDialog } from "../../../store/resampleDialog";
import { commitTransformOutput } from "../../../store/commitTransformOutput";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { useWorkbenchPreview } from "../workbench/useWorkbenchPreview";
import { resampleSeed } from "../../../lib/transformReopenSeed";
import { useReopenSeed } from "../resultcommit/useReopenSession";
import { useResampleRange } from "./useResampleRange";
import { defaultForm, formFromSeed, formToParams, withRangeDefaults, type ResampleForm } from "./resampleForm";

/** Debounce between an edit and the preview request. */
export const PREVIEW_DELAY_MS = 250;

export interface PreviewEntry {
  id: string;
  name: string;
  result?: ResampleComputed;
  error?: string;
}

export interface ResampleState {
  datasets: { id: string; name: string }[];
  picks: string[];
  togglePick: (id: string, on: boolean) => void;
  form: ResampleForm;
  setForm: (patch: Partial<ResampleForm>) => void;
  /** Replace the whole form (a preset Apply / Revert): no range defaults are filled in. */
  replaceForm: (form: ResampleForm) => void;
  /** The form started from a reopened result's recorded settings (so it outranks a preset or last used). */
  fromResult: boolean;
  /** The form's problem, if it cannot be previewed yet. */
  formError: string | null;
  /** The worksheet the subset-range section is shown for (one ticked dataset), else null. */
  rangeDataset: Dataset | null;
  /** Picks actually resampled (the "match" dataset is the grid, not a pick). */
  targets: Dataset[];
  /** Fresh preview entries for `targets` (empty while a preview is pending). */
  entries: PreviewEntry[];
  loading: boolean;
  focusId: string;
  setFocusId: (id: string) => void;
  channel: number;
  setChannel: (c: number) => void;
  warnings: TransformWarning[];
  /** A picked (or matched) dataset is a still-loading book: the preview above
   *  is counted on its downsampled preview rows, not the full data Create
   *  resolves and resamples. */
  previewOnly: boolean;
  blockedByUnits: boolean;
  unitsAcknowledged: boolean;
  setUnitsAcknowledged: (ok: boolean) => void;
  canCreate: boolean;
  busy: boolean;
  error: string | null;
  progress: BatchProgress | null;
  stop: () => void;
  create: () => Promise<void>;
  close: () => void;
}

const message = (e: unknown, fallback: string): string => (e instanceof Error ? e.message : fallback);

export function useResample(): ResampleState {
  const seed = useResampleDialog((s) => s.seed);
  const close = useResampleDialog((s) => s.close);
  const datasets = useApp((s) => s.datasets);
  const [picks, setPicks] = useState<string[]>(() => (seed ?? []).filter((id) => datasets.some((d) => d.id === id)));
  // Opened from a committed Resample result: start from its recorded grid, method and options (read once, only on the recorded source).
  const reopened = useReopenSeed("resample", seed?.[0]);
  const [form, setFormState] = useState<ResampleForm>(() => {
    const matchId = datasets.find((d) => !(seed ?? []).includes(d.id))?.id ?? datasets[0]?.id ?? "";
    const recorded = resampleSeed(reopened?.settings);
    return recorded ? formFromSeed(recorded, matchId) : defaultForm(matchId);
  });
  const [focus, setFocusId] = useState("");
  const [channel, setChannel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const batchAbort = useRef<AbortController | null>(null);
  useEffect(() => () => batchAbort.current?.abort(), []);

  const formParsed = useMemo(() => formToParams(form, datasets), [form, datasets]);
  const matchDs = form.mode === "match" ? datasets.find((d) => d.id === form.matchId) : undefined;
  const targets = useMemo(
    () => picks.flatMap((id) => datasets.find((d) => d.id === id && d.id !== matchDs?.id) ?? []),
    [picks, datasets, matchDs],
  );
  // The window's subset range bounds the input and the output grid (lib/transformResample `computeResampleRanged`).
  const recordedParams = reopened?.settings?.["params"];
  const rr = useResampleRange(targets, typeof recordedParams === "object" && recordedParams !== null ? (recordedParams as Record<string, unknown>)["fitRange"] : undefined);
  const parsed = useMemo(
    () => (typeof formParsed === "string" ? formParsed : rr.problem ? rr.problem : rr.range ? { ...formParsed, fitRange: rr.range } : formParsed),
    [formParsed, rr.problem, rr.range],
  );
  // Everything the preview depends on: the grid, the pick, and the data of
  // every picked dataset and of the match dataset (by object identity —
  // `tokenOf`).
  const key = useMemo(
    () =>
      typeof parsed === "string"
        ? ""
        : JSON.stringify([parsed, targets.map((d) => [d.id, tokenOf(d)]), matchDs ? tokenOf(matchDs) : null]),
    [parsed, targets, matchDs],
  );

  // The preview re-runs when the KEY changes, not whenever an unrelated store
  // change hands `targets` / `matchDs` a new identity (adding or renaming
  // another dataset, or each addDataset during create()). The shared workbench
  // shell (../workbench) debounces it, aborts it on an edit or unmount, and
  // never lets an older answer become the current preview.
  const preview = useWorkbenchPreview<PreviewEntry[]>({
    key: typeof parsed === "string" || !targets.length ? "" : key,
    delayMs: PREVIEW_DELAY_MS,
    run: (signal) => {
      if (typeof parsed === "string") return Promise.resolve([]);
      const match = matchDs ? { name: matchDs.name, data: matchDs.data } : null;
      return Promise.all(
        targets.map(async (ds): Promise<PreviewEntry> => {
          try {
            const result = await computeResampleRanged(parsed, ds, match, { preview: true, signal });
            return { id: ds.id, name: ds.name, result };
          } catch (e) {
            return { id: ds.id, name: ds.name, error: message(e, "resample failed") };
          }
        }),
      );
    },
  });

  const entries = preview.current ?? [];
  // Several targets can echo the identical sentence (e.g. every pick hits
  // the same "X units differ" or "N rows lie outside the range"); prefix by
  // source name so they read distinctly AND so the code+text pair
  // `TransformWarningList` keys its <li> by stays unique per dataset.
  const warnings = entries.flatMap((e) => {
    const ws = e.result?.warnings ?? [];
    return targets.length > 1 ? ws.map((w) => ({ ...w, text: `${e.name}: ${w.text}` })) : ws;
  });
  const previewOnly = targets.some((d) => d.pending) || Boolean(matchDs?.pending);
  const { acknowledged: unitsAcknowledged, setAcknowledged: setUnitsAcknowledged } = useAckForKey(key);
  const blockedByUnits = needsConfirm(warnings) && !unitsAcknowledged;
  const allOk = entries.length === targets.length && entries.every((e) => e.result);
  const focusId = targets.some((d) => d.id === focus) ? focus : (targets[0]?.id ?? "");

  function setForm(patch: Partial<ResampleForm>): void {
    setError(null);
    setFormState((f) => {
      const next = { ...f, ...patch };
      if (patch.mode === "step" || patch.mode === "range") {
        // Seed from the first ACTUAL target (never `picks[0]`, which may be
        // the match dataset -- not resampled itself, and not necessarily
        // first in `targets`), and from its analysis rows (exclusions/
        // filters pruned), not the possibly-wider stored `.data`.
        const seed = targets[0];
        return withRangeDefaults(next, seed ? resampleSource(seed) : undefined);
      }
      return next;
    });
  }

  async function create(): Promise<void> {
    if (typeof parsed === "string" || !allOk) return;
    // The acknowledgment is recorded per dataset as the exact unit pair it
    // accepted, so a replay onto differently-mismatched units is refused.
    const paramsFor = (ds: Dataset): ResampleParams => {
      const pair = unitsAcknowledged && matchDs ? xUnitConflict(resampleSource(ds), matchDs.data) : undefined;
      return pair ? { ...parsed, acceptedXUnits: pair } : parsed;
    };
    const s = useApp.getState;
    // The active dataset first, so its step is the one a template batch
    // applies to each file (inputIsTarget); the rest are explicit references.
    const active = s().activeId;
    const order = [...targets].sort((a, b) => Number(b.id === active) - Number(a.id === active));
    setBusy(true);
    setError(null);
    const ctrl = new AbortController();
    batchAbort.current = ctrl;
    const byId = new Map(order.map((d) => [d.id, d]));
    let results: BatchResult<Dataset>[];
    try {
      results = await runSequentialBatch(
        order.map((d) => ({ id: d.id, name: d.name })),
        async (item) => {
          const ds = byId.get(item.id);
          if (!ds) throw new Error("the input dataset is unavailable");
          // Through the shared commit contract: one undo step with its Library
          // result, and a repeat of the same resample adds nothing.
          const out = await commitTransformOutput(s, paramsFor(ds), ds.id, undefined, ctrl.signal);
          // A declined review is the user's choice, not a failure (the
          // pre-coordinator loop skipped it silently, the same way).
          if (!out) throw new BatchSkip("not created (review declined)");
          if (out.existing) throw new Error(`already added as “${out.name}”; nothing was duplicated`);
          return ds;
        },
        { signal: ctrl.signal, onProgress: setProgress },
      );
    } finally {
      batchAbort.current = null;
      setProgress(null);
      setBusy(false);
    }
    const made = results.flatMap((r) => (r.status === "created" ? [r.value] : []));
    const failed = results.flatMap((r) => (r.status === "failed" ? [`${r.item.name}: ${r.reason}`] : []));
    const stopped = results.filter((r) => r.status === "stopped");
    const skipped = results.flatMap((r) => (r.status === "skipped" ? [`${r.item.name}: ${r.reason}`] : []));
    if (made.length) {
      toast(`created ${made.length} resampled dataset${made.length === 1 ? "" : "s"}`, "ok");
      // Last used is written by a successful run, never by Apply or Cancel (preset contract P4).
      void import("./presetAdapter").then((m) => m.recordResampleRun(form)).catch(() => undefined);
    }
    if (!failed.length && !stopped.length) {
      close();
      return;
    }
    // Untick what WAS created, so fixing the rest and pressing Create again
    // does not create those a second time.
    setPicks((p) => p.filter((id) => !made.some((d) => d.id === id)));
    const done = made.length ? `resampled ${made.map((d) => d.name).join(", ")} (now unticked); ` : "";
    const notMade = [...failed, ...skipped, ...(stopped.length ? [`${stopped.length} stopped, nothing created`] : [])];
    setError(`${done}not created — ${notMade.join("; ")}`);
  }

  return {
    datasets: datasets.map((d) => ({ id: d.id, name: d.name })),
    picks,
    togglePick: (id, on) => setPicks((p) => (on ? (p.includes(id) ? p : [...p, id]) : p.filter((x) => x !== id))),
    form,
    setForm,
    replaceForm: (f) => { setError(null); setFormState(f); },
    fromResult: resampleSeed(reopened?.settings) !== null,
    formError: typeof parsed === "string" ? parsed : null,
    rangeDataset: rr.dataset,
    targets,
    entries,
    loading: preview.loading,
    focusId,
    setFocusId,
    channel,
    setChannel,
    warnings,
    previewOnly,
    blockedByUnits,
    unitsAcknowledged,
    setUnitsAcknowledged,
    canCreate: allOk && !blockedByUnits && !busy && targets.length > 0,
    busy,
    error,
    progress,
    stop: () => batchAbort.current?.abort(),
    create,
    close,
  };
}

// SIMS workshop, Region tab — state hook (audit P2.3, box 4). One profile and
// a depth region: every picked species' dose, peak, mean and junction depth
// are measured LIVE by `POST /api/sims/region` (calc.sims_region, the
// formulas and their stated rules), then exported as the backend's
// provenance-stamped CSV or added to the workspace's Reports (the
// `sims_region` report kind). Measuring creates no dataset and records no
// pipeline step: the summary is a report about a profile, not derived data.

import { useEffect, useMemo, useState } from "react";

import { reportEmit } from "../../../lib/api/report";
import { measureSimsRegion, type SimsRegionResult } from "../../../lib/api/sims";
import { csvBlob } from "../../../lib/csvCell";
import { saveBlob } from "../../../lib/download";
import { xExtent } from "../../../lib/plotDecimate";
import { tokenOf } from "../../../lib/previewKey";
import { ANALYSIS_SELECTION_VERSION } from "../../../lib/analysisSelection";
import { fitRangeText } from "../../../lib/analysisRangeRule";
import { putToolSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { simsRegionRows } from "./simsRegionRange";
import type { Dataset } from "../../../lib/types";
import { simsDepthUnit, simsSource, simsWireDataset, speciesOf } from "../../../lib/transformSims";
import { useSimsDialog } from "../../../store/simsDialog";
import { addReportWithProvenance } from "../../../store/addReportWithProvenance";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { useWorkbenchPreview } from "../workbench/useWorkbenchPreview";
import { EXTENSION } from "../../../lib/nameTail";

export const REGION_DELAY_MS = 250;

export type ThresholdMode = "fraction" | "absolute";

export interface RegionForm {
  lo: string;
  hi: string;
  species: string[];
  mode: ThresholdMode;
  /** Percent of each species' peak (mode "fraction") or an absolute value. */
  threshold: string;
}

export interface SimsRegionState {
  /** The profile measured (the range section's worksheet). */
  profile: Dataset | null;
  datasets: { id: string; name: string }[];
  datasetId: string;
  setDatasetId: (id: string) => void;
  labels: string[];
  xUnit: string;
  xName: string;
  form: RegionForm;
  setForm: (patch: Partial<RegionForm>) => void;
  formError: string | null;
  result: SimsRegionResult | undefined;
  previewError: string | null;
  loading: boolean;
  busy: boolean;
  exportCsv: () => void;
  addToReports: () => Promise<void>;
}

const message = (e: unknown, fallback: string): string => (e instanceof Error ? e.message : fallback);
const stem = (name: string): string => name.replace(EXTENSION, "");
const g = (v: number): string => String(Number(v.toPrecision(6)));

/** The dataset's name for the provenance, noting rows the analysis left out. */
export function leftOut(all: number, analysed: number, name: string): string {
  const n = all - analysed;
  return n > 0 ? `${name} (analysis rows: ${n} excluded or filtered row${n === 1 ? "" : "s"} left out)` : name;
}

/** The form's request fields, or one plain message saying what is missing. */
export function regionRequest(
  f: RegionForm,
  labels: readonly string[],
): { lo: number; hi: number; columns: number[]; threshold_mode: ThresholdMode; threshold: number } | string {
  const lo = Number(f.lo);
  const hi = Number(f.hi);
  if (!f.lo.trim() || !f.hi.trim() || !Number.isFinite(lo) || !Number.isFinite(hi)) return "Enter the region's two limits.";
  const columns = labels.flatMap((l, i) => (f.species.includes(l) ? [i] : []));
  if (!columns.length) return "Pick at least one species.";
  const t = Number(f.threshold);
  if (!f.threshold.trim() || !Number.isFinite(t)) return "Enter a threshold.";
  if (f.mode === "fraction" && !(t > 0 && t < 100)) return "The threshold percentage must lie strictly between 0 and 100.";
  return { lo, hi, columns, threshold_mode: f.mode, threshold: f.mode === "fraction" ? t / 100 : t };
}

function defaultForm(labels: readonly string[], time: readonly number[] | undefined): RegionForm {
  const range = time ? xExtent(time) : null;
  return {
    lo: range ? String(range[0]) : "",
    hi: range ? String(range[1]) : "",
    species: [...labels],
    mode: "fraction",
    threshold: "50",
  };
}

export function useSimsRegion(active: boolean): SimsRegionState {
  const seed = useSimsDialog((s) => s.seed);
  const datasets = useApp((s) => s.datasets);
  const [datasetId, setId] = useState(() =>
    datasets.some((d) => d.id === seed) ? (seed as string) : (datasets[0]?.id ?? ""),
  );
  const dataset = datasets.find((d) => d.id === datasetId);
  const whole = useMemo(() => (dataset ? simsSource(dataset) : undefined), [dataset]);
  // The tool's own subset range (never the focused window's): the measure reads its rows only.
  const own = useAnalysisSelection((s) => toolSelectionOf(s, "sims"));
  const item = own?.items.find((entry) => entry.datasetId === datasetId) ?? null;
  useEffect(() => {
    if (!active || !datasetId) return;
    // The slot follows the profile picked here; a new profile starts on its whole data.
    if (!toolSelectionOf(useAnalysisSelection.getState(), "sims")?.items.some((entry) => entry.datasetId === datasetId)) {
      putToolSelection("sims", {
        version: ANALYSIS_SELECTION_VERSION, source: "tool-default", createdAt: new Date().toISOString(),
        items: [{ datasetId, xKey: null, yKeys: [], errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, range: null, roi: null }],
      });
    }
  }, [active, datasetId]);
  const ranged = useMemo(() => (dataset ? simsRegionRows(dataset, item) : null), [dataset, item]);
  const source = ranged && !ranged.refusal ? ranged.data : whole;
  const labels = useMemo(() => (whole ? speciesOf(whole) : []), [whole]);
  const [form, setFormState] = useState<RegionForm>(() => defaultForm(labels, whole?.time));
  const [busy, setBusy] = useState(false);

  // Indices into the SOURCE's own labels (categorical columns never picked).
  const parsed = useMemo(() => regionRequest(form, whole?.labels ?? []), [form, whole]);
  const rangeRefusal = ranged?.refusal ?? null;
  // Finding 9: no preview fires while this tab is mounted-but-hidden.
  const key = useMemo(
    () => (!active || typeof parsed === "string" || rangeRefusal || !dataset ? "" : JSON.stringify([parsed, dataset.id, tokenOf(dataset), fitRangeText(item), item?.rowIds ?? null])),
    [active, parsed, dataset, rangeRefusal, item],
  );
  const preview = useWorkbenchPreview<SimsRegionResult>({
    key,
    delayMs: REGION_DELAY_MS,
    fallbackError: "region measures failed",
    run: (signal) => {
      if (typeof parsed === "string" || !dataset || !source) return Promise.reject(new Error("nothing to measure"));
      return measureSimsRegion(
        {
          dataset: simsWireDataset(source),
          // The CSV's provenance line: measured on the ANALYSIS rows, and says so
          // when exclusions or a row filter left some out.
          dataset_name: leftOut(dataset.data.time.length, whole?.time.length ?? 0, dataset.name) + (fitRangeText(item) ? ` (range: ${fitRangeText(item)})` : ""),
          ...parsed,
        },
        signal,
      );
    },
  });
  const result = preview.current ?? undefined;
  const xUnit = source ? simsDepthUnit(source) : "";
  const regionText = result ? `${g(result.region[0])}–${g(result.region[1])}${xUnit ? ` ${xUnit}` : ""}` : "";

  function setDatasetId(id: string): void {
    setId(id);
    const next = datasets.find((d) => d.id === id);
    const src = next ? simsSource(next) : undefined;
    // The region and species belong to the previous profile's depth range
    // and columns: re-seed both, keep the threshold rule.
    setFormState((f) => ({ ...defaultForm(src ? speciesOf(src) : [], src?.time), mode: f.mode, threshold: f.threshold }));
  }

  /** After a real export or report: the species and threshold as last used (the region names data, so the adapter drops it). */
  const rememberRun = (): void => void import("./simsRegionPresetAdapter").then((m) => m.recordSimsRegionRun(form)).catch(() => undefined);

  function exportCsv(): void {
    if (!result || !dataset) return;
    saveBlob(csvBlob(result.csv), `${stem(dataset.name)}_region_${regionText.replace(/[^\w.-]+/g, "_")}.csv`);
    rememberRun();
  }

  async function addToReports(): Promise<void> {
    if (!result || !dataset || busy) return;
    setBusy(true);
    try {
      const title = `SIMS region ${regionText} — ${dataset.name}`;
      const { report } = await reportEmit({
        kind: "sims_region",
        result: result as unknown as Record<string, unknown>,
        title,
        source_refs: [{ kind: "dataset", id: dataset.id, name: dataset.name }],
      });
      addReportWithProvenance(title, report, dataset.id);
      rememberRun();
      toast("added the region measures to the report", "ok");
    } catch (e) {
      toast(message(e, "could not add the report"), "danger");
    } finally {
      setBusy(false);
    }
  }

  return {
    profile: dataset ?? null,
    datasets: datasets.map((d) => ({ id: d.id, name: d.name })),
    datasetId,
    setDatasetId,
    labels,
    xUnit,
    xName: String(source?.metadata?.x_column_name ?? "") || "x",
    form,
    setForm: (patch) => setFormState((f) => ({ ...f, ...patch })),
    formError: typeof parsed === "string" ? parsed : rangeRefusal,
    result,
    previewError: preview.error || null,
    loading: preview.loading,
    busy,
    exportCsv,
    addToReports,
  };
}

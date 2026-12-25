import { ANALYSIS_SELECTION_VERSION } from "./analysisSelectionVersion";
import { INPUTS_PARAM, recordedInputs } from "./resultInputsRecord";
import { signalRecipeInputData, signalRecipeLabel } from "./signalRecipe";
import { secondaryRecipeInputData } from "./spectralSecondaryWindow";
import type { Dataset } from "./types";

export const ANALYSIS_RESULT_VERSION = 1 as const;

export interface AnalysisResultProducer {
  id: string;
  label: string;
  version: number;
}

export interface AnalysisResultSource {
  datasetId: string;
  role: "input";
}

export interface AnalysisResultOutput {
  datasetId: string;
  role: "linked-worksheet";
  /** Which part of ONE computation this worksheet holds, when the computation
   *  wrote several (a reflectivity fit's model curves and SLD profiles, a band
   *  run's bands). `outputs[0]` stays the primary output; absent on single-output
   *  envelopes and on every envelope saved before it existed. A separate field,
   *  not a new `role`, so an older build still reads the envelope. */
  part?: string;
}

export interface AnalysisResultSelection {
  datasetId: string;
  channels: { index: number; label: string; unit: string }[];
  xRange?: [number, number];
}

export type AnalysisResultValue = string | number | boolean | null | AnalysisResultValue[] | { [key: string]: AnalysisResultValue };

export interface AnalysisResultTable {
  title?: string;
  columns: string[];
  rows: (string | number | null)[][];
}

/** `fingerprint` (lib/resultInputsRecord.ts): the referenced dataset-resident
 *  record's digest when the envelope was written. A record that no longer
 *  matches it is shown as changed, never silently read in its place. Absent on
 *  envelopes saved before it existed (read as before). */
export type AnalysisResultSettingsRef =
  | { datasetId: string; field: "analysisRecipe" | "peakTable" | "fitSpec"; fingerprint?: string }
  | { datasetId: string; field: "reflFits"; recordId: string; fingerprint?: string };

/** A durable catalog record for an analysis. Scientific output stays in its
 * established authority (for Signal Processing, the linked worksheet and its
 * `analysisRecipe`); this envelope points to that authority instead of
 * duplicating parameters or arrays that could drift. Producer ids are open,
 * so a newer build's result kind remains readable as a generic result. */
export interface AnalysisResult {
  version: typeof ANALYSIS_RESULT_VERSION;
  id: string;
  name: string;
  producer: AnalysisResultProducer;
  sources: AnalysisResultSource[];
  outputs: AnalysisResultOutput[];
  /** Read-only legacy field: early envelopes snapshotted the recipe's
   *  channels/X range, which drift when `bindSignalRecipe` rewrites the
   *  recipe. New envelopes omit it; the result workspace reads the linked
   *  output's `analysisRecipe` and falls back to this only without one. */
  selection?: AnalysisResultSelection;
  settingsRef?: AnalysisResultSettingsRef;
  scalarValues?: Record<string, number | string | null>;
  /** Producer settings that are themselves the durable authority. Unlike a
   *  settingsRef this contains no source arrays; statistical results use it
   *  to retain the exact question that produced their saved tables. */
  parameters?: Record<string, AnalysisResultValue>;
  /** Small, immutable result tables whose established authority is this
   *  envelope. Large numerical outputs remain linked worksheets via
   *  tableRefs so project files and the DOM stay bounded. */
  tables?: AnalysisResultTable[];
  tableRefs?: { datasetId: string; label: string }[];
  plotBindings?: { datasetId: string; channels: number[]; xChannel?: number | null }[];
  warnings: string[];
  createdAt: string;
  updatedAt?: string;
  notes?: string;
  /** Save-time freshness (lib/analysisResultFreshness.ts): the sources' data
   *  fingerprint as of the output's last computation, and whether the output
   *  was known stale. Absent in files saved before them (read as current). */
  sourceFingerprint?: string;
  stale?: true;
}

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function strings(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return null;
  return [...new Set(value)];
}

function sources(value: unknown): AnalysisResultSource[] | null {
  if (!Array.isArray(value)) return null;
  const out: AnalysisResultSource[] = [];
  for (const item of value) {
    const entry = object(item);
    if (!entry || typeof entry.datasetId !== "string" || entry.role !== "input") return null;
    if (!out.some((source) => source.datasetId === entry.datasetId)) {
      out.push({ datasetId: entry.datasetId, role: "input" });
    }
  }
  return out;
}

function outputs(value: unknown): AnalysisResultOutput[] | null {
  if (!Array.isArray(value)) return null;
  const out: AnalysisResultOutput[] = [];
  for (const item of value) {
    const entry = object(item);
    if (!entry || typeof entry.datasetId !== "string" || entry.role !== "linked-worksheet") return null;
    if (!out.some((output) => output.datasetId === entry.datasetId)) {
      const trimmed = typeof entry.part === "string" ? entry.part.trim() : "";
      const part = trimmed && trimmed.length <= 64 ? trimmed : null;
      out.push({ datasetId: entry.datasetId, role: "linked-worksheet", ...(part ? { part } : {}) });
    }
  }
  return out;
}

function selection(value: unknown): AnalysisResultSelection | undefined {
  const raw = object(value);
  if (!raw || typeof raw.datasetId !== "string" || !Array.isArray(raw.channels)) return undefined;
  const channels: AnalysisResultSelection["channels"] = [];
  for (const value of raw.channels) {
    const channel = object(value);
    if (!channel || typeof channel.index !== "number" || !Number.isInteger(channel.index) || channel.index < 0 ||
        typeof channel.label !== "string" || typeof channel.unit !== "string") return undefined;
    channels.push({ index: channel.index, label: channel.label, unit: channel.unit });
  }
  const range = raw.xRange;
  const xRange = Array.isArray(range) && range.length === 2 && range.every((v) => typeof v === "number" && Number.isFinite(v)) && range[0] < range[1]
    ? [range[0], range[1]] as [number, number]
    : undefined;
  return { datasetId: raw.datasetId, channels, ...(xRange ? { xRange } : {}) };
}

function settingsRef(value: unknown): AnalysisResult["settingsRef"] {
  const raw = object(value);
  if (!raw || typeof raw.datasetId !== "string") return undefined;
  const fingerprint = typeof raw.fingerprint === "string" && raw.fingerprint ? { fingerprint: raw.fingerprint } : {};
  if (raw.field === "reflFits") {
    return typeof raw.recordId === "string" && raw.recordId
      ? { datasetId: raw.datasetId, field: raw.field, recordId: raw.recordId, ...fingerprint }
      : undefined;
  }
  return raw.field === "analysisRecipe" || raw.field === "peakTable" || raw.field === "fitSpec"
    ? { datasetId: raw.datasetId, field: raw.field, ...fingerprint }
    : undefined;
}

function scalarValues(value: unknown): AnalysisResult["scalarValues"] {
  const raw = object(value);
  if (!raw) return undefined;
  const out: NonNullable<AnalysisResult["scalarValues"]> = {};
  for (const [key, item] of Object.entries(raw)) {
    if ((typeof item === "number" && !Number.isFinite(item)) ||
        (typeof item !== "number" && typeof item !== "string" && item !== null)) return undefined;
    out[key] = item;
  }
  return out;
}

function resultValue(value: unknown, budget: { remaining: number }, depth = 0): AnalysisResultValue | undefined {
  if (depth > 32 || --budget.remaining < 0) return undefined;
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    if (value.length > 2_000_000) return undefined;
    const out: AnalysisResultValue[] = [];
    for (const item of value) {
      const parsed = resultValue(item, budget, depth + 1);
      if (parsed === undefined) return undefined;
      out.push(parsed);
    }
    return out;
  }
  const raw = object(value);
  if (!raw || Object.keys(raw).length > 100_000) return undefined;
  const out: Record<string, AnalysisResultValue> = {};
  for (const [key, item] of Object.entries(raw)) {
    const parsed = resultValue(item, budget, depth + 1);
    if (parsed === undefined) return undefined;
    out[key] = parsed;
  }
  return out;
}

function parameters(value: unknown): AnalysisResult["parameters"] {
  // Cap the aggregate tree as well as each collection, against a hand-edited
  // project. Far above real selections: over a bound, the settings are lost.
  const parsed = resultValue(value, { remaining: 10_000_000 });
  return parsed && !Array.isArray(parsed) && typeof parsed === "object" ? parsed : undefined;
}

/** What a producer caps its own tables to (see statisticalTestAnalysisResult);
 *  earlier releases drop the whole list on reopen above these. */
export const INLINE_TABLE_LIMITS = { tables: 32, columns: 256, rows: 10_000, cells: 100_000 } as const;
/** What a reopen accepts: far above, since not every producer caps. */
const READ_LIMITS = { tables: 256, columns: 10_000, rows: 2_000_000, cells: 10_000_000 } as const;

function tables(value: unknown): AnalysisResult["tables"] {
  const limits = READ_LIMITS;
  if (!Array.isArray(value) || value.length > limits.tables) return undefined;
  const out: NonNullable<AnalysisResult["tables"]> = [];
  let cells = 0;
  for (const item of value) {
    const raw = object(item);
    if (!raw || !Array.isArray(raw.columns) || raw.columns.length > limits.columns ||
        !raw.columns.every((column) => typeof column === "string") ||
        !Array.isArray(raw.rows) || raw.rows.length > limits.rows) return undefined;
    cells += raw.columns.length * raw.rows.length;
    if (cells > limits.cells) return undefined;
    const rows: AnalysisResultTable["rows"] = [];
    for (const row of raw.rows) {
      if (!Array.isArray(row) || row.length !== raw.columns.length ||
          !row.every((cell) => cell === null || typeof cell === "string" ||
            (typeof cell === "number" && Number.isFinite(cell)))) return undefined;
      rows.push([...row] as AnalysisResultTable["rows"][number]);
    }
    out.push({
      ...(typeof raw.title === "string" && raw.title ? { title: raw.title } : {}),
      columns: [...raw.columns] as string[], rows,
    });
  }
  return out;
}

function tableRefs(value: unknown): AnalysisResult["tableRefs"] {
  if (!Array.isArray(value)) return undefined;
  const out: NonNullable<AnalysisResult["tableRefs"]> = [];
  for (const item of value) {
    const entry = object(item);
    if (!entry || typeof entry.datasetId !== "string" || typeof entry.label !== "string") return undefined;
    out.push({ datasetId: entry.datasetId, label: entry.label });
  }
  return out;
}

function plotBindings(value: unknown): AnalysisResult["plotBindings"] {
  if (!Array.isArray(value)) return undefined;
  const out: NonNullable<AnalysisResult["plotBindings"]> = [];
  for (const item of value) {
    const entry = object(item);
    if (!entry || typeof entry.datasetId !== "string" || !Array.isArray(entry.channels) ||
        !entry.channels.every((channel) => typeof channel === "number" && Number.isInteger(channel) && channel >= 0)) return undefined;
    const xChannel = entry.xChannel === null
      ? null
      : typeof entry.xChannel === "number" && Number.isInteger(entry.xChannel) && entry.xChannel >= 0
        ? entry.xChannel
        : undefined;
    out.push({
      datasetId: entry.datasetId,
      channels: [...new Set(entry.channels as number[])],
      ...(xChannel !== undefined || entry.xChannel === null ? { xChannel } : {}),
    });
  }
  return out;
}

function oneBaseLegacyOutlierTables(value: AnalysisResult["tables"]): AnalysisResult["tables"] {
  return value?.map((table) => {
    const column = table.columns.findIndex((name) => name.toLowerCase() === "source row");
    if (column < 0) return table;
    return { ...table, rows: table.rows.map((row) => {
      const next = [...row];
      if (typeof next[column] === "number" && Number.isInteger(next[column])) next[column]++;
      return next;
    }) };
  });
}

function oneBaseLegacyOutlierWarning(value: string): string {
  if (!/non-finite source rows?/.test(value)) return value;
  const separator = value.lastIndexOf(": ");
  if (separator < 0) return value;
  const list = value.slice(separator + 2);
  const ellipsis = list.indexOf(", …");
  const end = ellipsis >= 0 ? ellipsis : list.endsWith(".") ? list.length - 1 : list.length;
  const rows = list.slice(0, end).split(", ");
  if (!rows.length || rows.some((row) => !/^\d+$/.test(row))) return value;
  return value.slice(0, separator + 2) + rows.map((row) => Number(row) + 1).join(", ") + list.slice(end);
}

/** Drop malformed records, preserve records from unknown producers, and never
 * clamp missing source ids: missing inputs are a diagnostic state the result
 * workspace must be able to explain. */
export function sanitizeAnalysisResults(value: unknown, warnings?: string[]): AnalysisResult[] {
  if (!Array.isArray(value)) return [];
  const out: AnalysisResult[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    const raw = object(item);
    const producer = object(raw?.producer);
    const sourceRefs = sources(raw?.sources);
    const outputRefs = outputs(raw?.outputs);
    const warningList = strings(raw?.warnings);
    if (!raw || raw.version !== ANALYSIS_RESULT_VERSION || typeof raw.id !== "string" || !raw.id ||
        ids.has(raw.id) || typeof raw.name !== "string" || !raw.name.trim() || !producer ||
        typeof producer.id !== "string" || !producer.id || typeof producer.label !== "string" ||
        typeof producer.version !== "number" || !Number.isInteger(producer.version) || producer.version < 1 ||
        sourceRefs === null || outputRefs === null || warningList === null ||
        typeof raw.createdAt !== "string" || !raw.createdAt) {
      warnings?.push(`${typeof raw?.name === "string" ? `analysis result "${raw.name}"` : "a saved analysis result"} could not be read and was dropped`);
      continue;
    }
    ids.add(raw.id);
    const selected = selection(raw.selection);
    const settings = settingsRef(raw.settingsRef);
    const scalars = scalarValues(raw.scalarValues);
    const savedParameters = parameters(raw.parameters);
    const inlineTables = tables(raw.tables);
    const savedTableRefs = tableRefs(raw.tableRefs);
    const plots = plotBindings(raw.plotBindings);
    const batchSelection = producer.id === "analysis-batch" ? object(savedParameters?.["selection"]) : null;
    const unsupportedBatchSelection = producer.id === "analysis-batch" &&
      batchSelection?.version !== ANALYSIS_SELECTION_VERSION;
    const legacyOutlier = producer.id === "outlier-screening" && producer.version === 1;
    if ((raw.parameters != null && !savedParameters) || (raw.tables != null && !inlineTables)) {
      warnings?.push(`part of the analysis result "${raw.name}" could not be read and was dropped`);
    }
    out.push({
      version: ANALYSIS_RESULT_VERSION,
      id: raw.id,
      name: raw.name.trim(),
      producer: { id: producer.id, label: producer.label, version: legacyOutlier ? 2 : producer.version },
      sources: sourceRefs,
      outputs: outputRefs,
      ...(selected ? { selection: selected } : {}),
      ...(settings ? { settingsRef: settings } : {}),
      ...(scalars ? { scalarValues: scalars } : {}),
      ...(savedParameters ? { parameters: savedParameters } : {}),
      ...(inlineTables ? { tables: legacyOutlier ? oneBaseLegacyOutlierTables(inlineTables) : inlineTables } : {}),
      ...(savedTableRefs ? { tableRefs: savedTableRefs } : {}),
      ...(plots ? { plotBindings: plots } : {}),
      warnings: unsupportedBatchSelection
        ? [...warningList, "The saved batch selection version is unsupported; rerun the batch before using its values."]
        : legacyOutlier ? warningList.map(oneBaseLegacyOutlierWarning) : warningList,
      createdAt: raw.createdAt,
      ...(typeof raw.updatedAt === "string" && raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
      ...(typeof raw.notes === "string" && raw.notes.trim() ? { notes: raw.notes } : {}),
      ...(typeof raw.sourceFingerprint === "string" && raw.sourceFingerprint ? { sourceFingerprint: raw.sourceFingerprint } : {}),
      ...(raw.stale === true || unsupportedBatchSelection ? { stale: true as const } : {}),
    });
  }
  return out;
}

export function signalAnalysisResult(
  id: string,
  source: Dataset,
  output: Dataset,
  createdAt = new Date().toISOString(),
  secondary?: Dataset,
): AnalysisResult | null {
  return output.derivedFrom?.datasetId === source.id ? signalEnvelope(id, source, output, createdAt, secondary, signalInputs(source, output, secondary)) : null;
}

/** C9 inputs of a signal output (the shared `parameters.inputs` block). Signal Processing
 *  reads each source's X column (its time axis: the correction ops trim and smooth along
 *  it, the spectral ops transform it) over exactly the rows `signalRecipeInputData` hands
 *  the compute (every row unless the recipe asks for the analysis view). Absent, never
 *  guessed, when a recorded second source is not available or the rows cannot be read. */
function signalInputs(source: Dataset, output: Dataset, secondary?: Dataset): AnalysisResultValue | undefined {
  const recipe = output.analysisRecipe;
  if (!recipe) return undefined;
  const ref = recipe.kind === "spectral" ? recipe.secondarySource : undefined;
  if (ref && secondary?.id !== ref.datasetId) return undefined;
  const sources = ref && secondary ? [source, secondary] : [source];
  try {
    return recordedInputs(sources, { xKey: null, views: sources.map((d, i) => (i === 0 ? signalRecipeInputData(recipe, d) : secondaryRecipeInputData(recipe, d))) });
  } catch {
    return undefined;
  }
}

function signalEnvelope(
  id: string,
  source: Pick<Dataset, "id" | "name" | "errorRoles">,
  output: Dataset,
  createdAt: string,
  secondary?: Pick<Dataset, "id" | "name" | "errorRoles">,
  inputs?: AnalysisResultValue,
): AnalysisResult | null {
  const recipe = output.analysisRecipe;
  if (!recipe) return null;
  const secondaryRef = recipe.kind === "spectral" ? recipe.secondarySource : undefined;
  const recordedSecondary = secondary?.id === secondaryRef?.datasetId
    ? secondary
    : secondaryRef
      ? { id: secondaryRef.datasetId, name: secondaryRef.datasetName }
      : undefined;
  const sourceLabel = recordedSecondary ? `${source.name} vs ${recordedSecondary.name}` : source.name;
  return {
    version: ANALYSIS_RESULT_VERSION,
    id,
    name: `${signalRecipeLabel(recipe)} · ${sourceLabel}`,
    producer: { id: "signal-processing", label: "Signal Processing", version: 1 },
    sources: [
      { datasetId: source.id, role: "input" },
      ...(recordedSecondary ? [{ datasetId: recordedSecondary.id, role: "input" as const }] : []),
    ],
    outputs: [{ datasetId: output.id, role: "linked-worksheet" }],
    settingsRef: { datasetId: output.id, field: "analysisRecipe" },
    // The recipe stays the settings authority; `inputs` only describes what it read.
    ...(inputs !== undefined ? { parameters: { [INPUTS_PARAM]: inputs } } : {}),
    tableRefs: [{ datasetId: output.id, label: output.name }],
    plotBindings: [{ datasetId: output.id, channels: output.data.labels.map((_, index) => index) }],
    warnings: recipe.kind === "spectral" && (
      (source.errorRoles?.length ?? 0) > 0 || (secondary?.errorRoles?.length ?? 0) > 0
    )
      ? ["Bound uncertainties were not propagated into this spectral output."]
      : [],
    createdAt,
  };
}

/** Migrate pre-result-envelope workspaces exactly once: callers invoke this
 * only when the top-level `analysisResults` key is absent. Deterministic ids
 * make repeated opens stable; an explicitly saved empty array stays empty.
 * An output whose source is not in the file KEEPS its result (owner
 * decision): the source ref names the missing id, and the result workspace
 * reports it as a missing-source diagnostic that clears if the source returns. */
export function migrateLegacySignalResults(datasets: readonly Dataset[], createdAt: string): AnalysisResult[] {
  const byId = new Map(datasets.map((dataset) => [dataset.id, dataset]));
  return datasets.flatMap((output) => {
    const sourceId = output.derivedFrom?.datasetId;
    const source = sourceId === undefined ? undefined : byId.get(sourceId) ?? { id: sourceId, name: output.name };
    const secondaryRef = output.analysisRecipe?.kind === "spectral"
      ? output.analysisRecipe.secondarySource
      : undefined;
    const secondary = secondaryRef
      ? byId.get(secondaryRef.datasetId) ?? { id: secondaryRef.datasetId, name: secondaryRef.datasetName }
      : undefined;
    const result = source ? signalEnvelope(`analysis-${output.id}`, source, output, createdAt, secondary) : null;
    return result ? [result] : [];
  });
}

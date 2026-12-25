// Saved transformation recipes (PRIMARY_SOFTWARE_AUDIT_PLAN P2.5, box 4) —
// WHAT A RECIPE EXPECTS OF THE DATASET IT IS APPLIED TO.
//
// A transformation recipe is an analysis template (lib/template.ts: a named,
// versioned list of recorded pipeline steps) that also declares its input:
// the recording input's column layout, which of those columns the steps
// actually read, their units, and the metadata fields they read. Pure.
//
// WHY A LAYOUT AND NOT A LIST OF NAMES. Recorded steps address columns by
// POSITION: an expression's letters (A = channel 0), a stack's `channels`, an
// unstack's key/category/value, a join's numeric key, a split's `col`, a fit's
// `yKey`/`xKey`. And a later step addresses columns of an EARLIER step's
// output, whose layout follows the input's. So applying a recipe to a dataset
// whose columns differ is done by building a working copy laid out like the
// recording input (lib/recipePreflight.ts's `conformData`) — every recorded
// index, in every later step, then means what it meant when recorded.
// Remapping the indices inside each step instead would only fix the steps
// that read the input directly, not the ones reading derived outputs.
//
// WHICH COLUMNS ARE REQUIRED. Only what the steps that read the INPUT itself
// reference: every enabled step up to and including the first step that
// derives a new dataset (later steps read that output). A whole-table op
// (transpose, append by position, dataset math) requires every column. The
// layout stops at the last required column; the target's other columns follow
// it unchanged in the working copy. A recipe that READS a column it adds
// records the whole width instead (`fullWidth`): that column lands after it.
//
// THE EXAMPLE MAY ALREADY CARRY THE RECIPE'S OWN COLUMNS. Recording "add
// column d = A*2" leaves `d` on the recording dataset; read naively it would
// become an input the recipe needs. When the example's trailing computed
// columns are exactly the ones the recipe adds, in order, they are left out.

import { referencedColumns } from "./formula";
import { correctionChannels, correctionTouchesY, stepsReadX, xOf, type ExpectedX } from "./recipeExpectX";
import { metaValue, isPresent, type MetaPath } from "./metadataKeys";
import { errorRoleViewDefaults } from "./errorbars";
import type { PipelineStep } from "./pipeline";
import { stepNeedsXUnit, stepXUnit } from "./signalXUnit";
import { sanitizeSignalAnalysisRecipe, signalRecipeNeedsXUnit } from "./signalRecipe";
import type { Dataset } from "./types";

export interface ExpectedColumn {
  name: string;
  unit: string;
  /** A step reads this column. Unrequired positions only keep the layout. */
  required: boolean;
}

export interface RecipeExpectations {
  /** The recording input's layout, channel 0 first, up to the last required. */
  columns: ExpectedColumn[];
  /** `columns` is the recording input's WHOLE layout: set when a step reads a column the recipe adds, which lands
   *  after every column of the sheet, so a file of another width must be laid out like the recording first. A recipe
   *  that never reads its added columns runs on any width and keeps the file's own columns. */
  fullWidth?: boolean;
  /** Metadata fields the steps read (a promoted factor's path). */
  metadata: MetaPath[];
  /** The dataset the expectations were read from (display only). */
  example?: string;
  /** The recording input's X column (name and unit), recorded when a step reads X (a fit, an x correction,
   *  a formula using `x`, a resample ...). Absent on recipes saved before it existed: X is then not checked. */
  x?: ExpectedX;
  /** A sims step calibrates WITHOUT a stated time-unit override, so the
   *  target's OWN recorded x unit must already be a time unit (finding 6). */
  needsTimeUnitX?: boolean;
  /** A direct SIMS x-scale recipe is dimensionful: its numeric factor is
   *  valid only for the exact x unit it was recorded against. The empty
   *  string deliberately means "the recording had no x unit". */
  scaleInputUnit?: string;
  /** X-sensitive Signal Processing recipes are valid only for the exact
   * recorded X unit. Empty deliberately means the recording was unknown. */
  signalInputUnit?: string;
}

/** Ops that edit their dataset in place (lib/metadataRun.ts's IN_PLACE_OPS —
 *  repeated as two literals so this pure module stays light). */
const IN_PLACE = new Set(["promote", "metaclean"]);

/** A step that edits the dataset it runs on rather than deriving a new one. */
export function editsInPlace(step: PipelineStep): boolean {
  if (step.kind === "transform") return IN_PLACE.has(String(step.params.op));
  return step.kind === "expression" || step.kind === "correction" || step.kind === "reset";
}

/** A step that derives a new dataset (later steps continue on it). */
export function derivesOutput(step: PipelineStep): boolean {
  return step.kind === "transform" && !IN_PLACE.has(String(step.params.op));
}

/** The enabled steps that read the recipe's input: up to and including the
 *  first that derives a new dataset. */
export function inputSegment(steps: readonly PipelineStep[]): PipelineStep[] {
  const out: PipelineStep[] = [];
  for (const s of steps) {
    if (!s.enabled) continue;
    out.push(s);
    if (derivesOutput(s)) break;
  }
  return out;
}

/** Transforms whose output has every column of their input in its place, so a later step still names the input's. */
const KEEPS_COLUMNS = new Set(["resample", "fillmissing", "standardize", "dedupe"]);
const keepsColumns = (p: PipelineStep["params"]): boolean =>
  KEEPS_COLUMNS.has(String(p.op)) || (p.op === "sigop" && p.method === "reduce-nth"); // the one filter that returns every column

/** The enabled steps whose column positions are the input's (or the recipe's own added columns after them):
 *  `inputSegment`, and on through the transforms that keep the columns in place. */
export function columnSteps(steps: readonly PipelineStep[]): PipelineStep[] {
  const out: PipelineStep[] = [];
  for (const s of steps) {
    if (!s.enabled) continue;
    out.push(s);
    if (derivesOutput(s) && (s.params.inputIsTarget === false || !keepsColumns(s.params))) break;
  }
  return out;
}

/** 0-based channel index of a formula letter ("A" → 0, "AA" → 26), or null. */
export function letterIndex(name: string): number | null {
  if (!/^[A-Z]+$/.test(name)) return null;
  let n = 0;
  for (const ch of name) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const ints = (v: unknown): number[] =>
  (Array.isArray(v) ? v : [v]).filter((x): x is number => typeof x === "number" && Number.isInteger(x));

/** The name-referenced columns a sims step (`lib/transformSims.ts`) reads:
 *  the normalization reference + RSF target names and the background's
 *  `keep` names — the same names `simsRequest`'s `columnIndex` resolves,
 *  refusing by name on replay when one is missing (2026-09 review finding
 *  6). Declaring them here (resolved to the EXAMPLE's positions by the
 *  caller, which alone knows its labels) is what lets preflight catch a
 *  target missing one of them BEFORE a replay, instead of failing mid-run. */
function simsColumnNames(step: PipelineStep): string[] {
  const p = step.params;
  const names: string[] = [];
  // A `simscompare` step (lib/transformSimsCompare.ts) reads its species by
  // name too — from the recipe's input as from each other profile.
  // A `simsalign` step also reads its reference species by name.
  if (p.op === "simsalign" && typeof p.reference === "string") names.push(p.reference);
  if (Array.isArray(p.species)) names.push(...p.species.filter((n): n is string => typeof n === "string"));
  const bg = p.background as { keep?: unknown } | undefined;
  if (Array.isArray(bg?.keep)) names.push(...bg.keep.filter((n): n is string => typeof n === "string"));
  const norm = p.normalization as { reference?: unknown; rsf?: unknown } | undefined;
  if (typeof norm?.reference === "string") names.push(norm.reference);
  if (norm?.rsf && typeof norm.rsf === "object" && !Array.isArray(norm.rsf)) {
    names.push(...Object.keys(norm.rsf as Record<string, unknown>));
  }
  return names;
}

/** The input columns the steps read: `all`, or the channel indices.
 *  `labels`: the recording EXAMPLE's column names, needed only to resolve a
 *  sims step's BY-NAME references (background keep / normalization
 *  reference / RSF targets) into positions — every other op already
 *  addresses columns by position. */
export function inputColumnRefs(
  steps: readonly PipelineStep[],
  labels: readonly string[] = [],
  /** The channel a Curve Fit template step (no recorded yKey) fits on the example: the first non-error one. */
  templateY = 0,
): { all: boolean; cols: Set<number> } {
  const cols = new Set<number>();
  let correctsY = false;
  const add = (v: unknown) => ints(v).forEach((c) => c >= 0 && cols.add(c));
  for (const s of columnSteps(steps)) {
    const p = s.params;
    if (s.kind === "expression") {
      const { letters, valid } = referencedColumns(String(p.expr ?? ""));
      if (!valid) return { all: true, cols };
      for (const l of letters) add(letterIndex(l));
    } else if (s.kind === "correction") {
      // A correction edits every channel of the sheet, in the units those channels have: a y offset recorded on
      // counts must not run on kilocounts. The channels it matters for are the ones the other steps read; a
      // `signalChannels` subset is named outright.
      add(correctionChannels(s));
      if (correctionTouchesY(s)) correctsY = true;
    } else if (s.kind === "fit") {
      // A legacy {model}-only step fits values[0] (executeSteps); a Curve Fit template step fits the first
      // non-error channel (lib/fitTemplateReplay.ts).
      add(typeof p.yKey === "number" ? p.yKey : p.fitTemplate ? templateY : 0);
      add(p.xKey);
      add((p.weight as { errKey?: unknown } | undefined)?.errKey); // a weighted fit's σ column
    } else if (derivesOutput(s)) {
      if (p.inputIsTarget === false) break; // reads a recorded dataset, not this one
      switch (String(p.op)) {
        case "transpose":
        case "algebra":
          return { all: true, cols };
        case "merge":
          if (p.match !== "name") return { all: true, cols };
          break;
        case "stack": add(p.channels); break;
        case "unstack": add([p.key, p.category, p.value]); break;
        case "join": add(p.leftKey); break; // a text key is a sidecar name, not a channel
        case "split": if (typeof p.colName !== "string") add(p.col); break; // a text column is found by NAME on the run's sheet
        case "sigop": {
          // The filters read `channels`; an inverse FFT reads its magnitude and phase columns.
          add(p.channels);
          const a = (p.args ?? {}) as { magnitudeChannel?: unknown; phaseChannel?: unknown };
          add([a.magnitudeChannel, a.phaseChannel]);
          break;
        }
        case "spectrogram": add(p.channel); break;
        case "fillmissing":
        case "standardize": add(p.channels); break;
        case "dedupe": add(p.keys); break; // none named: whole rows are compared, in any order
        case "signal": {
          const recipe = p.recipe as { channels?: unknown } | undefined;
          if (Array.isArray(recipe?.channels)) {
            add(recipe.channels.map((channel) => (channel as { index?: unknown } | null)?.index));
          }
          break;
        }
        // resample reads every channel but needs none of them.
        case "sims":
        case "simscompare":
        case "simsalign":
          for (const name of simsColumnNames(s)) {
            const i = labels.indexOf(name);
            if (i >= 0) cols.add(i);
          }
          break;
        default: break;
      }
    }
  }
  // A correction nobody else reads a channel after has nothing narrower to be checked against: every channel.
  return { all: correctsY && cols.size === 0, cols };
}

//: The header text detected recorded time units the parser writes
// canonically — kept in sync BY EYE with `quantized.time_units` (a Python
// module this pure TS leaf cannot import); a recorded x unit that isn't one
// of these is treated as "not yet a time unit" for `needsTimeUnitX` below.
const KNOWN_TIME_UNITS = new Set(["s", "ms", "min", "h"]);

/** A dataset's recorded x unit ("" when unknown) — the same 3-key fallback
 *  as `lib/transformResample.ts`'s `xUnitOf`, duplicated (not imported) so
 *  this leaf module stays free of that workshop's API/store import chain. */
export function recordedXUnit(d: Dataset): string {
  for (const key of ["xUnit", "x_column_unit", "xColumnUnit"]) {
    const raw = d.data.metadata?.[key];
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  }
  return "";
}

/** Whether `d`'s recorded x unit is already a recognized time unit — a sims
 *  calibration step recorded WITHOUT a stated override needs this to be
 *  true on the dataset it runs on (`calc.sims_depth.calibrate_depth`
 *  refuses otherwise). Exported for `lib/recipePreflight.ts`. */
export function hasTimeUnitX(d: Dataset): boolean {
  return KNOWN_TIME_UNITS.has(recordedXUnit(d));
}

/** True when the recipe's sims step calibrates WITHOUT a stated time-unit
 *  override — the target's OWN recorded x unit must then already be a time
 *  unit, or the run fails mid-replay with `calibrate_depth`'s refusal
 *  (2026-09 review finding 6: declared here so preflight catches it first). */
function needsTimeUnitX(steps: readonly PipelineStep[]): boolean {
  return inputSegment(steps).some((s) => {
    if (s.kind !== "transform" || s.params.op !== "sims") return false;
    const cal = s.params.calibration as { method?: unknown; timeUnit?: unknown } | undefined;
    return Boolean(cal) && cal?.method !== "scale" && !(typeof cal?.timeUnit === "string" && cal.timeUnit.trim());
  });
}

/** The x unit captured by the first direct-scale SIMS step. New scale
 * recipes always carry it; undefined keeps legacy, non-scale recipes
 * compatible. Runtime replay independently enforces the same condition. */
function scaleInputUnit(steps: readonly PipelineStep[]): string | undefined {
  for (const s of inputSegment(steps)) {
    if (s.kind !== "transform" || s.params.op !== "sims") continue;
    const cal = s.params.calibration as { method?: unknown; inputUnit?: unknown } | undefined;
    if (cal?.method === "scale" && typeof cal.inputUnit === "string") return cal.inputUnit.trim();
  }
  return undefined;
}

function signalInputUnit(steps: readonly PipelineStep[]): string | undefined {
  for (const step of inputSegment(steps)) {
    if (step.kind === "transform" && stepNeedsXUnit(step.params)) { const u = stepXUnit(step.params); if (u !== undefined) return u; }
    if (step.kind !== "transform" || step.params.op !== "signal") continue;
    const recipe = sanitizeSignalAnalysisRecipe(step.params.recipe);
    if (recipe && signalRecipeNeedsXUnit(recipe) && recipe.xUnit !== undefined) return recipe.xUnit.trim();
  }
  return undefined;
}

/** The names of the columns the recipe's own in-place steps append, in order.
 *  Exported for lib/recipePreflight.ts's `conformData` (finding #1): an
 *  in-place step (`addFormula`, `promote`) always lands its new column after
 *  EVERY base column the dataset holds at that moment, so a working copy that
 *  also carries the target's own extra columns would shift that landing past
 *  the index a later recorded step addresses. */
export function addedColumnNames(steps: readonly PipelineStep[]): string[] {
  return inputSegment(steps).flatMap(addedNames);
}

/** The names of the columns one step appends. */
export const addedNames = (s: PipelineStep): string[] =>
  s.kind === "expression" || (s.kind === "transform" && s.params.op === "promote")
    ? [String(s.params.name ?? ""), ...(typeof s.params.sigmaName === "string" ? [s.params.sigmaName] : [])] // P2.5 σ column
    : [];

/** How many of `ds`'s columns came with it, i.e. all but a trailing copy of the columns the recipe itself adds
 *  (a re-run on the sheet it was recorded on). */
export function inputWidth(steps: readonly PipelineStep[], ds: Dataset): number {
  const added = [...new Set(addedColumnNames(steps))]; // an "edit column" records the same name again
  const formulas = (ds.formulas ?? []).map((f) => f.name);
  const own = added.length > 0 && formulas.length >= added.length && added.every((n, i) => n === formulas[formulas.length - added.length + i]);
  return ds.data.labels.length - (own ? added.length : 0);
}

/** The metadata paths the steps read (every enabled promote step). */
function metadataRefs(steps: readonly PipelineStep[]): MetaPath[] {
  const seen = new Set<string>();
  const out: MetaPath[] = [];
  for (const s of steps) {
    const path = s.params.path;
    if (!s.enabled || s.kind !== "transform" || s.params.op !== "promote" || !Array.isArray(path)) continue;
    const p = path.filter((k): k is string => typeof k === "string");
    const key = JSON.stringify(p);
    if (p.length && !seen.has(key)) {
      seen.add(key);
      out.push(p);
    }
  }
  return out;
}

/** A sheet the recipe's own correction has already run on holds converted units (Oe → T, a moment per gram, a
 *  derivative's). What a run reads is the file as it was, so those come from the sheet's uncorrected base. */
export function asFileOf(steps: readonly PipelineStep[], sheet: Dataset): Dataset {
  const raw = sheet.raw;
  if (!raw || !inputSegment(steps).some((s) => s.kind === "correction")) return sheet;
  const keep = <T,>(base: T[], now: T[]): T[] => [...base, ...now.slice(base.length)]; // then the computed columns
  return { ...sheet, data: { ...sheet.data, labels: keep(raw.labels, sheet.data.labels), units: keep(raw.units, sheet.data.units), metadata: raw.metadata } };
}

/** Read a recipe's expectations off `example`, the dataset it was recorded
 *  on (or one laid out like it). */
export function deriveExpectations(steps: readonly PipelineStep[], sheet: Dataset): RecipeExpectations {
  const example = asFileOf(steps, sheet);
  const d = example.data;
  const added = [...new Set(addedColumnNames(steps))]; // an "edit column" records the same name again
  const formulas = (example.formulas ?? []).map((f) => f.name);
  const tail = formulas.slice(formulas.length - added.length);
  const own = added.length > 0 && tail.length === added.length && tail.every((n, i) => n === added[i]);
  const width = d.labels.length - (own ? added.length : 0);
  const refs = inputColumnRefs(steps, d.labels, templateChannel(example));
  const inRange = [...refs.cols].filter((c) => c < width);
  // A step reads a column the recipe adds (or a whole-table transform takes them all along): its place counts.
  const adds = columnSteps(steps).some((s) => addedNames(s).length > 0);
  const fullWidth = adds && ([...refs.cols].some((c) => c >= width) || (refs.all && columnSteps(steps).some(derivesOutput)));
  const last = refs.all || fullWidth ? width - 1 : inRange.length ? Math.max(...inRange) : -1;
  const columns = d.labels.slice(0, last + 1).map((name, i) => ({
    name,
    unit: d.units[i] ?? "",
    required: refs.all || refs.cols.has(i),
  }));
  const scaleUnit = scaleInputUnit(steps);
  const signalUnit = signalInputUnit(steps);
  return {
    columns,
    ...(fullWidth ? { fullWidth: true } : {}),
    metadata: metadataRefs(steps),
    example: example.name,
    ...(stepsReadX(inputSegment(steps)) ? { x: xOf(example) } : {}),
    ...(needsTimeUnitX(steps) ? { needsTimeUnitX: true } : {}),
    ...(scaleUnit !== undefined ? { scaleInputUnit: scaleUnit } : {}),
    ...(signalUnit !== undefined ? { signalInputUnit: signalUnit } : {}),
  };
}

function sanitizeX(v: unknown): ExpectedX | undefined {
  const r = (v ?? {}) as Record<string, unknown>;
  return typeof r.name === "string" && typeof r.unit === "string" ? { name: r.name, unit: r.unit } : undefined;
}

/** The channel a Curve Fit template step fits on `example` (the first that is not an error column). */
function templateChannel(example: Dataset): number {
  const hidden = new Set(errorRoleViewDefaults(example).hiddenChannels);
  const k = example.data.labels.findIndex((_, i) => !hidden.has(i));
  return k < 0 ? 0 : k;
}

/** Validate an expectations block read from storage, a file or a `.dwk`
 *  (user-editable JSON): undefined when absent or malformed. */
export function sanitizeExpectations(v: unknown): RecipeExpectations | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.columns) || !Array.isArray(o.metadata)) return undefined;
  const columns: ExpectedColumn[] = [];
  for (const c of o.columns) {
    const r = (c ?? {}) as Record<string, unknown>;
    if (typeof r.name !== "string" || typeof r.unit !== "string" || typeof r.required !== "boolean") return undefined;
    columns.push({ name: r.name, unit: r.unit, required: r.required });
  }
  const metadata: MetaPath[] = [];
  for (const p of o.metadata) {
    if (!Array.isArray(p) || !p.length || !p.every((k) => typeof k === "string")) return undefined;
    metadata.push([...(p as string[])]);
  }
  return {
    columns,
    metadata,
    ...(o.fullWidth === true ? { fullWidth: true } : {}),
    ...(typeof o.example === "string" ? { example: o.example } : {}),
    ...(sanitizeX(o.x) ? { x: sanitizeX(o.x) } : {}),
    ...(o.needsTimeUnitX === true ? { needsTimeUnitX: true } : {}),
    ...(typeof o.scaleInputUnit === "string" ? { scaleInputUnit: o.scaleInputUnit.trim() } : {}),
    ...(typeof o.signalInputUnit === "string" ? { signalInputUnit: o.signalInputUnit.trim() } : {}),
  };
}

/** "M (emu), T (K)" — the required columns, for a one-line summary. */
export function expectationsText(e: RecipeExpectations | undefined): string {
  if (!e) return "no declared input";
  const cols = e.columns.filter((c) => c.required).map((c) => (c.unit ? `${c.name} (${c.unit})` : c.name));
  const meta = e.metadata.map((p) => p.join(" › "));
  const parts = [cols.length ? `columns ${cols.join(", ")}` : "no specific columns"];
  if (e.x) parts.push(`x ${e.x.unit ? `${e.x.name} (${e.x.unit})` : e.x.name}`);
  if (meta.length) parts.push(`metadata ${meta.join(", ")}`);
  if (e.scaleInputUnit !== undefined) parts.push(`x unit ${e.scaleInputUnit || "unknown"}`);
  if (e.signalInputUnit !== undefined) parts.push(`signal x unit ${e.signalInputUnit || "unknown"}`);
  return parts.join("; ");
}

/** The dataset a recording most likely ran on: the first deriving step's
 *  recorded input (when it was the pipeline target and is still loaded),
 *  else `fallback` (the active dataset). */
export function recordingInputId(
  steps: readonly PipelineStep[],
  loaded: ReadonlySet<string>,
  fallback: string | null,
): string | null {
  const first = inputSegment(steps).find(derivesOutput);
  const input = first?.params.inputIsTarget === false ? undefined : (first?.params.input as { id?: unknown } | undefined);
  return typeof input?.id === "string" && loaded.has(input.id) ? input.id : fallback;
}

/** Whether `ds` carries the metadata field at `path`. */
export function hasMetadata(ds: Dataset, path: MetaPath): boolean {
  return isPresent(metaValue(ds.data.metadata, path));
}

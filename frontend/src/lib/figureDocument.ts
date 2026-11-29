/**
 * Versioned canonical figure document (F1.2).
 *
 * This module defines the persistence boundary only. Stage/store integration,
 * legacy workspace migration, and the full reversible export adapters remain
 * separate campaign slices. Keeping this pure lets those migrations land
 * behind characterization tests instead of changing every surface at once.
 */
import { errKeysFromBindings, type ErrorBinding } from "./errorRoles";
import type { FigureOverrides } from "./figureOverrides";
import { sanitizeFigureOverrides } from "./figureOverridesSanitize";
import { sanitizeExportSeriesStyles, type ExportSeriesStyle } from "./publicationStyles";
import { PLOT_MARKS, type PlotMark } from "./plotMarks";
import { sanitizeFigureEncoding, type FigureEncoding } from "./figureEncoding";
import type { FigureOverlays } from "./figureOverlays";
import { sanitizePlotView, snapshotView, type PlotView } from "./plotview";
import { decodeCell } from "./nonFiniteCells";
import type { DataStruct } from "./types";

export const FIGURE_DOCUMENT_SCHEMA = "quantized.figure" as const;
export const FIGURE_DOCUMENT_VERSION = 2 as const;

/** Bindings have one owner; they are deliberately removed from visual state. */
export type FigureViewState = Omit<PlotView, "xKey" | "yKeys" | "y2Keys" | "errKeys" | "groupKey" | "facetKey">;

export interface FigureBindings {
  datasetId: string | null;
  xKey: number | null;
  /** null preserves PlotView's “automatic/all channels” selection sentinel. */
  yKeys: number[] | null;
  y2Keys: number[] | null;
  groupKey: number | null;
  facetKey: number | null;
  /** Canonical rich error roles: X/Y, symmetric, and asymmetric are representable. */
  errors: ErrorBinding[];
  /** P1.4 Color-by / Symbol-by / legend-label source (lib/plotEncodingBinding).
   *  ABSENT, not null, when unset — a document without one serializes exactly
   *  as before the field existed. Not projected into PlotView: the document is
   *  its only home, read by the Stage and the export straight off it. */
  encoding?: FigureEncoding;
}

export interface FigureDataState {
  mode: "live" | "frozen";
  /** Required for frozen documents; absent for live documents. */
  snapshot?: DataStruct;
  /** ISO-8601 time the snapshot was taken. Frozen documents only, and ABSENT when unknown (a document frozen before
   *  the field existed, a legacy publication figure migrated from `figureDocs`): never guessed, so "frozen on <date>"
   *  is shown only when the date is real. v0.45.0 drops it on open + save (safe-drop: display provenance only). */
  frozenAt?: string;
}

export interface FigurePlotState {
  mark: PlotMark;
  view: FigureViewState;
  /** Elided ranges stay editable even where today's renderer supports only X breaks. */
  axisBreaks: {
    x: [number, number][];
    y: [number, number][];
    y2: [number, number][];
  };
}

export interface FigureOutputSettings {
  format: string;
  stylePreset: string;
  dpi: number;
  transparent: boolean;
  filename: string | null;
}

/** F1's persisted shape. v2 adds `publication`; this remains migration input only. */
export interface FigureDocumentV1 {
  schema: typeof FIGURE_DOCUMENT_SCHEMA;
  version: 1;
  id: string;
  name: string;
  bindings: FigureBindings;
  data: FigureDataState;
  plot: FigurePlotState;
  output: FigureOutputSettings;
}

/** Exact publication-only settings that PlotView cannot represent. */
export interface FigurePublicationState {
  /** Raw backend overrides; absent publication means derive only from canonical PlotView. */
  overrides: FigureOverrides | null;
  /** Absent derives styles from PlotView; null omits them; an array is exact. */
  seriesStyles?: (ExportSeriesStyle | null)[] | null;
}

export interface FigureDocumentV2 extends Omit<FigureDocumentV1, "version"> {
  version: typeof FIGURE_DOCUMENT_VERSION;
  /** Absent on migrated v1 documents, preserving canonical-only render derivation. */
  publication?: FigurePublicationState;
  /** Gap audit 5 lane C: the fit curve this figure draws, and a Peak Analyzer
   *  fit's fitted background (lib/figureOverlays.ts). ABSENT when there is
   *  none. v0.34.0 DROPS it on open + save (measured); it is classified
   *  "derived" in lib/workspaceForwardCompat.ts, not gated: this build redraws
   *  a Curve Fit's curve on the focused window from the dataset's saved
   *  FitSpec (which 0.34 keeps). Everything else it held is lost by a 0.34
   *  round trip until re-fit -- that module's header lists exactly what. */
  overlays?: FigureOverlays;
}

export type FigureDocument = FigureDocumentV2;

export interface CreateFigureDocumentInput {
  id: string;
  name: string;
  datasetId: string | null;
  view: PlotView;
  mark?: PlotMark;
  groupKey?: number | null;
  facetKey?: number | null;
  axisBreaks?: Partial<FigurePlotState["axisBreaks"]>;
  /** Prefer dataset ErrorBindings; legacy PlotView.errKeys are the fallback. */
  errors?: readonly ErrorBinding[];
  encoding?: FigureEncoding;
  data?: FigureDataState;
  output?: Partial<FigureOutputSettings>;
  publication?: FigurePublicationState;
  overlays?: FigureOverlays;
}

const DEFAULT_OUTPUT: FigureOutputSettings = {
  format: "pdf",
  stylePreset: "default",
  dpi: 300,
  transparent: false,
  filename: null,
};

/** `{ frozenAt }` when `data` carries a parseable date, else `{}`: a bad value never reaches the Library. A live
 *  document never has one (it is only ever spread beside a snapshot). */
function frozenAtOf(data: { frozenAt?: unknown }): { frozenAt?: string } {
  const at = data.frozenAt;
  return typeof at === "string" && Number.isFinite(Date.parse(at)) ? { frozenAt: at } : {};
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

// Exported (P1.3 code-review cleanup 5): `lib/plotRecipe.ts` imports this
// directly for its `view.errKeys` fallback rather than keeping a byte-
// duplicated private copy, so the legacy symmetric-Y projection rule never
// drifts onto two definitions.
export function legacyErrorBindings(errKeys: Readonly<Record<number, number>>): ErrorBinding[] {
  return Object.entries(errKeys).flatMap(([target, channel]) => {
    const targetKey = Number(target);
    // Field order matches the ErrorBinding interface (channel, target, axis,
    // side) -- every other constructor (sanitizeFigureDocument's validator,
    // errorRoles.ts's inferErrorBindings, canonicalErrors.ts's
    // appendErrorBinding) already agrees on it. `applyFigurePublicationEdit`'s
    // stale-baseline check compares a reconstruction built from THIS function
    // against the original document via JSON.stringify, which is sensitive to
    // object key insertion order even when every field value is identical --
    // a mismatched order here silently rejected a legitimate Apply.
    return Number.isInteger(targetKey) && Number.isInteger(channel)
      ? [{ channel, target: targetKey, axis: "y" as const, side: "both" as const }]
      : [];
  });
}

/**
 * Pure seed adapter for new documents. It removes binding fields from the
 * visual state so later editors cannot accidentally create two authorities.
 */
export function createFigureDocument(input: CreateFigureDocumentInput): FigureDocument {
  // P1.5: `groupKey` is bindings-owned (like xKey/yKeys/y2Keys/errKeys) --
  // pulled out of the view here so it never leaks into `plot.view` too.
  // `input.groupKey` (an explicit constructor arg, unchanged from before this
  // field existed on PlotView) stays the authority; a caller that threads a
  // live `input.view.groupKey` passes it through `input.groupKey` explicitly
  // (see `updateFigureDocumentFromPlotView` below) rather than this destructure
  // silently picking it up a second, possibly-stale way. F4.4: `facetKey`
  // (also a PlotView field now) is bindings-owned the SAME way -- same
  // destructure-and-discard, same explicit-constructor-arg authority.
  const {
    xKey, yKeys, y2Keys, errKeys, groupKey: _viewGroupKey, facetKey: _viewFacetKey, ...view
  } = clone(snapshotView(input.view));
  const data = input.data ?? { mode: "live" as const };
  if (data.mode === "frozen" && data.snapshot === undefined) {
    throw new Error("a frozen figure document requires a data snapshot");
  }
  if (data.mode === "live" && data.snapshot !== undefined) {
    throw new Error("a live figure document cannot own a frozen data snapshot");
  }

  return {
    schema: FIGURE_DOCUMENT_SCHEMA,
    version: FIGURE_DOCUMENT_VERSION,
    id: input.id,
    name: input.name,
    bindings: {
      datasetId: input.datasetId,
      xKey,
      yKeys,
      y2Keys,
      groupKey: input.groupKey ?? null,
      facetKey: input.facetKey ?? null,
      errors: input.errors ? clone([...input.errors]) : legacyErrorBindings(errKeys),
      ...(input.encoding === undefined ? {} : { encoding: clone(input.encoding) }),
    },
    data: data.snapshot === undefined ? { mode: data.mode } : { mode: data.mode, snapshot: clone(data.snapshot), ...frozenAtOf(data) },
    plot: {
      mark: input.mark ?? "line",
      view,
      axisBreaks: {
        x: input.axisBreaks?.x?.map((range) => [...range]) ?? [],
        y: input.axisBreaks?.y?.map((range) => [...range]) ?? [],
        y2: input.axisBreaks?.y2?.map((range) => [...range]) ?? [],
      },
    },
    output: {
      format: input.output?.format ?? DEFAULT_OUTPUT.format,
      stylePreset: input.output?.stylePreset ?? DEFAULT_OUTPUT.stylePreset,
      dpi: input.output?.dpi ?? DEFAULT_OUTPUT.dpi,
      transparent: input.output?.transparent ?? DEFAULT_OUTPUT.transparent,
      filename: input.output?.filename ?? DEFAULT_OUTPUT.filename,
    },
    ...(input.publication === undefined ? {} : { publication: clone(input.publication) }),
    ...(input.overlays === undefined ? {} : { overlays: clone(input.overlays) }),
  };
}

/** Project a document into today's focused-window facade without mutating it. */
export function figureDocumentToPlotView(document: FigureDocument): PlotView {
  return {
    ...clone(document.plot.view),
    xKey: document.bindings.xKey,
    yKeys: clone(document.bindings.yKeys),
    // P1.5: project the canonical groupKey binding into the live facade too
    // -- without this a window's durable groupKey (survives save/reopen/
    // undo via the document) never reached the interactive Stage's own
    // render pipeline (usePlotPayload), so a grouped figure opened here
    // rendered as an ordinary ungrouped plot despite the binding being
    // right there in `document.bindings`.
    groupKey: document.bindings.groupKey,
    // F4.4: same projection, for the same reason -- `facetKey` is bindings-
    // owned (see `createFigureDocument`'s doc), so without this a window's
    // durable facet binding (survives save/reopen/recipe-apply via the
    // document) never reached the render layer (`MultiPanelStage.tsx`'s
    // `facetCompositionFromBinding` fallback), and a faceted figure opened
    // here rendered as an ordinary ungrouped plot despite the binding being
    // right there in `document.bindings`.
    facetKey: document.bindings.facetKey,
    y2Keys: clone(document.bindings.y2Keys),
    errKeys: errKeysFromBindings(document.bindings.errors),
  };
}

export interface UpdateFigureDocumentInput {
  view: PlotView;
  name?: string;
  datasetId?: string | null;
}

/** Commit the focused PlotView facade back into its canonical document. */
export function updateFigureDocumentFromPlotView(
  document: FigureDocument,
  input: UpdateFigureDocumentInput,
): FigureDocument {
  // The legacy facade can edit only symmetric Y errors. Preserve richer X and
  // asymmetric roles while replacing the projection it can actually control.
  const sameDataset = input.datasetId === undefined || input.datasetId === document.bindings.datasetId;
  const richErrors = document.bindings.errors.filter(
    (binding) => binding.axis !== "y" || binding.side !== "both",
  );
  return createFigureDocument({
    id: document.id,
    name: input.name ?? document.name,
    datasetId: input.datasetId === undefined ? document.bindings.datasetId : input.datasetId,
    view: input.view,
    mark: document.plot.mark,
    // P1.5: commit the LIVE facade's groupKey back to the canonical document
    // (mirrors xKey/yKeys/errKeys above being sourced from `input.view`,
    // not the stale `document.bindings` copy) -- an in-Stage grouping edit
    // (Graph Builder commit, or a future direct picker) now round-trips
    // through undo/redo, close/reopen, and export exactly like every other
    // binding already did.
    groupKey: input.view.groupKey,
    // F4.4: commit the LIVE facade's facetKey back too, same reasoning as
    // groupKey above -- a `facetByColumn` gesture (or a resolved recipe's
    // rebuild) sets the live singleton, and this is the ONE place that
    // durably commits it back onto the canonical document.
    facetKey: input.view.facetKey,
    errors: [...richErrors, ...legacyErrorBindings(input.view.errKeys)],
    // P1.4: channel indices of the BOUND dataset, so they survive every facade
    // commit except a rebind to a different one (like facetKey's own reset).
    encoding: sameDataset ? document.bindings.encoding : undefined,
    data: document.data,
    axisBreaks: document.plot.axisBreaks,
    output: document.output,
    publication: document.publication,
    // Row-aligned to the BOUND dataset: a rebind drops them (as `encoding`).
    overlays: sameDataset ? document.overlays : undefined,
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function integerOrNull(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : null;
}

function integerList(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((item): item is number => Number.isInteger(item) && item >= 0)
    : [];
}

function integerListOrNull(value: unknown): number[] | null {
  return value === null ? null : integerList(value);
}

function errorBindings(value: unknown): ErrorBinding[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate): ErrorBinding[] => {
    if (!isObject(candidate)) return [];
    const { channel, target, axis, side } = candidate;
    if (!Number.isInteger(channel) || (channel as number) < 0) return [];
    if (!Number.isInteger(target) || (target as number) < -1) return [];
    if (axis !== "x" && axis !== "y") return [];
    if (side !== "both" && side !== "+" && side !== "-") return [];
    // The Origin-apply marker (ErrorBinding.origin) rides along; only `true` counts.
    return [{ channel: channel as number, target: target as number, axis, side, ...(candidate.origin === true ? { origin: true as const } : {}) }];
  });
}

function axisBreaks(value: unknown): FigurePlotState["axisBreaks"] {
  const object = isObject(value) ? value : {};
  const ranges = (candidate: unknown): [number, number][] =>
    Array.isArray(candidate)
      ? candidate.flatMap((range): [number, number][] =>
          Array.isArray(range) && range.length === 2 &&
          Number.isFinite(range[0]) && Number.isFinite(range[1]) && range[0] < range[1]
            ? [[range[0], range[1]]]
            : [])
      : [];
  return { x: ranges(object.x), y: ranges(object.y), y2: ranges(object.y2) };
}

/** Restore a frozen JSON snapshot without weakening the runtime DataStruct
 * type. BUG-023 sentinel strings recover exact non-finite values and signed
 * zero. A legacy `null` remains readable as NaN under the pre-BUG-023
 * fail-soft contract (its original NaN/infinity identity is unrecoverable).
 * Any other non-cell rejects only this frozen document, not the workspace. */
function normalizeFrozenDataStruct(value: unknown): DataStruct | null {
  if (!isObject(value) || !isObject(value.metadata)) return null;
  const cells = (candidate: unknown): number[] | null =>
    Array.isArray(candidate) && candidate.every((cell) => cell === null || decodeCell(cell) !== undefined)
      ? candidate.map((cell) => cell === null ? Number.NaN : decodeCell(cell) as number)
      : null;
  const time = cells(value.time);
  if (!time || !Array.isArray(value.values)) return null;
  const values = value.values.map(cells);
  if (values.includes(null)) return null;
  if (
    !Array.isArray(value.labels) || !value.labels.every((item) => typeof item === "string") ||
    !Array.isArray(value.units) || !value.units.every((item) => typeof item === "string")
  ) return null;
  return {
    ...(clone(value) as unknown as DataStruct),
    time,
    values: values as number[][],
    labels: [...value.labels],
    units: [...value.units],
    metadata: clone(value.metadata),
  };
}

function figureView(value: unknown, bindings: FigureBindings): FigureViewState {
  const sanitized = sanitizePlotView({
    ...(isObject(value) ? value : {}),
    xKey: bindings.xKey,
    yKeys: bindings.yKeys,
    groupKey: bindings.groupKey,
    facetKey: bindings.facetKey,
    y2Keys: bindings.y2Keys,
    errKeys: errKeysFromBindings(bindings.errors),
  });
  const {
    xKey: _xKey, yKeys: _yKeys, groupKey: _groupKey, facetKey: _facetKey, y2Keys: _y2Keys, errKeys: _errKeys, ...view
  } = sanitized;
  return clone(view);
}

function publicationState(value: unknown): FigurePublicationState | undefined {
  if (!isObject(value)) return undefined;
  const overrides = value.overrides === null ? null : sanitizeFigureOverrides(value.overrides);
  if (!("seriesStyles" in value)) return { overrides };
  const seriesStyles = value.seriesStyles === null ? null : sanitizeExportSeriesStyles(value.seriesStyles);
  return { overrides, seriesStyles };
}

/**
 * Validate an untrusted persisted document. Malformed optional fields degrade
 * to safe defaults; a bad envelope, identity, data mode, or frozen snapshot
 * rejects the whole document.
 */
export function sanitizeFigureDocument(value: unknown): FigureDocument | null {
  if (
    !isObject(value) ||
    value.schema !== FIGURE_DOCUMENT_SCHEMA ||
    (value.version !== 1 && value.version !== FIGURE_DOCUMENT_VERSION)
  ) return null;
  if (typeof value.id !== "string" || !value.id || typeof value.name !== "string") return null;
  if (!isObject(value.bindings) || !isObject(value.data) || !isObject(value.plot)) return null;

  const rawBindings = value.bindings;
  const datasetId = typeof rawBindings.datasetId === "string" || rawBindings.datasetId === null
    ? rawBindings.datasetId
    : null;
  const bindings: FigureBindings = {
    datasetId,
    xKey: integerOrNull(rawBindings.xKey),
    yKeys: integerListOrNull(rawBindings.yKeys),
    y2Keys: integerListOrNull(rawBindings.y2Keys),
    groupKey: integerOrNull(rawBindings.groupKey),
    facetKey: integerOrNull(rawBindings.facetKey),
    errors: errorBindings(rawBindings.errors),
  };
  const encoding = sanitizeFigureEncoding(rawBindings.encoding);
  if (encoding) bindings.encoding = encoding;

  const mode = value.data.mode;
  if (mode !== "live" && mode !== "frozen") return null;
  if (mode === "live" && value.data.snapshot !== undefined) return null;
  const frozenSnapshot = mode === "frozen" ? normalizeFrozenDataStruct(value.data.snapshot) : null;
  if (mode === "frozen" && !frozenSnapshot) return null;

  const mark = PLOT_MARKS.includes(value.plot.mark as PlotMark) ? value.plot.mark as PlotMark : "line";
  const rawOutput = isObject(value.output) ? value.output : {};
  const dpi = typeof rawOutput.dpi === "number" && Number.isFinite(rawOutput.dpi) && rawOutput.dpi > 0
    ? rawOutput.dpi
    : DEFAULT_OUTPUT.dpi;

  const migratedPublication = value.version === FIGURE_DOCUMENT_VERSION
    ? publicationState(value.publication)
    : undefined;
  // Shape-checked only: the curves are validated where they are drawn
  // (lib/figureOverlays.liveOverlaysFromDocument), which keeps that code lazy.
  const overlays = isObject(value.overlays) ? clone(value.overlays) as unknown as FigureOverlays : undefined;
  return {
    schema: FIGURE_DOCUMENT_SCHEMA,
    version: FIGURE_DOCUMENT_VERSION,
    id: value.id,
    name: value.name,
    bindings,
    data: mode === "frozen"
      ? { mode, snapshot: frozenSnapshot!, ...frozenAtOf(value.data) }
      : { mode },
    plot: {
      mark,
      view: figureView(value.plot.view, bindings),
      axisBreaks: axisBreaks(value.plot.axisBreaks),
    },
    output: {
      format: typeof rawOutput.format === "string" ? rawOutput.format : DEFAULT_OUTPUT.format,
      stylePreset: typeof rawOutput.stylePreset === "string" ? rawOutput.stylePreset : DEFAULT_OUTPUT.stylePreset,
      dpi,
      transparent: typeof rawOutput.transparent === "boolean" ? rawOutput.transparent : DEFAULT_OUTPUT.transparent,
      filename: typeof rawOutput.filename === "string" || rawOutput.filename === null
        ? rawOutput.filename
        : DEFAULT_OUTPUT.filename,
    },
    ...(migratedPublication === undefined ? {} : { publication: migratedPublication }),
    ...(overlays === undefined ? {} : { overlays }),
  };
}

/** Envelope check used to route future migrations without accepting versions we do not understand. */
export function figureDocumentVersion(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  return candidate.schema === FIGURE_DOCUMENT_SCHEMA && Number.isInteger(candidate.version)
    ? candidate.version as number
    : null;
}

// `serializeFigureDocument`, `deserializeFigureDocument` live in ./figureDocumentWire.ts: no eager module uses them.
export * from "./figureDocumentWire";

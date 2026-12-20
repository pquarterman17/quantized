// The validating half of figureDocument.ts (bundle diet, plans/BUNDLE_HEADROOM.md):
// the untrusted-JSON sanitizer for a persisted figure document. Moved here verbatim.
// Every caller is a workspace-load or lazy path (lib/windowDocumentPersistence.ts,
// lib/workspaceEditableFigures.ts, lib/figureDocumentWire.ts); no eager module
// uses it. figureDocument.ts does NOT re-export it (an `export *` edge from an eager
// module keeps this file, and the override and series-style sanitizers behind
// it, in the entry chunk), so callers import this file by path and the bundler
// writes it into the lazy chunks that use it.

import { errKeysFromBindings, type ErrorBinding } from "./errorRoles";
import {
  DEFAULT_OUTPUT,
  FIGURE_DOCUMENT_SCHEMA,
  FIGURE_DOCUMENT_VERSION,
  type FigureBindings,
  type FigureDocument,
  type FigurePlotState,
  type FigurePublicationState,
  type FigureViewState,
} from "./figureDocument";
import { sanitizeFigureOverrides } from "./figureOverridesParse";
import { sanitizeExportSeriesStyles } from "./publicationStyles";
import { PLOT_MARKS, type PlotMark } from "./plotMarks";
import { sanitizeFigureEncoding } from "./figureEncoding";
import type { FigureOverlays } from "./figureOverlays";
import { sanitizePlotView } from "./plotviewRead";
import { decodeCell } from "./nonFiniteCells";
import type { DataStruct } from "./types";

function clone<T>(value: T): T {
  return structuredClone(value);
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
      ? { mode, snapshot: frozenSnapshot!, ...(typeof value.data.frozenAt === "string" ? { frozenAt: value.data.frozenAt } : {}) }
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

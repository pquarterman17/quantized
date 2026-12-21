// Reading a stored plot-overlay set (a `.dwk`, a template). Split out of `plotOverlays.ts`: only lazy readers (`plotviewRead`, `workspaceRungSets`) call it.

import { DEFAULT_OVERLAY_LEVEL, DEFAULT_SMOOTHER_SPAN, overlaysOn, type OverlayBand, type PlotOverlays } from "./plotOverlays";

const BANDS: readonly OverlayBand[] = ["none", "confidence", "prediction"];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const level = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1 ? v : DEFAULT_OVERLAY_LEVEL;

/** A stored value (a `.dwk` plot view) -> a valid overlay set, or
 *  null (off). Unknown or malformed pieces are dropped rather than trusted. */
export function sanitizePlotOverlays(raw: unknown): PlotOverlays | null {
  if (!isObj(raw)) return null;
  const line = isObj(raw.line)
    ? { band: BANDS.includes(raw.line.band as OverlayBand) ? (raw.line.band as OverlayBand) : "none", level: level(raw.line.level) }
    : null;
  const span = isObj(raw.smoother) ? raw.smoother.span : null;
  const smoother =
    isObj(raw.smoother) ? { span: typeof span === "number" && span >= 0.05 && span <= 1 ? span : DEFAULT_SMOOTHER_SPAN } : null;
  const ellipse = isObj(raw.ellipse)
    ? { level: level(raw.ellipse.level), ...(raw.ellipse.kind === "mean" ? { kind: "mean" as const } : {}) }
    : null;
  const out: PlotOverlays = { line, smoother, ellipse, ...(raw.centroid === true ? { centroid: true } : {}), ...(raw.hull === true ? { hull: true } : {}) };
  return overlaysOn(out) ? out : null;
}

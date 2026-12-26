// Offer a canvas' drawn tick increments (`lib/liveTickSteps.ts`) to an export
// spec as HINTS (`x_step_hint` / `y_step_hint` / `y2_step_hint`). Applied
// only by the exports OF the focused window's own view -- Stage Export figure
// and Copy figure (`lib/figureSpecStage.ts`) and the Publication preview of
// that window (`workshops/figurebuilder/canonicalSession.sessionTickHints`),
// which therefore send the same request. The shared spec builder adds none,
// so batch export, Send to report, Figure Page and every other figure of the
// same dataset never carry them (review N1). The backend takes a hint only
// when it fits the laid-out export axes (`calc.tick_hint`). Export-only, so
// it rides the lazy export path rather than the startup bundle.

import { flagKind, xFlagTime } from "./columnTimeKinds";
import type { FigureSpec } from "./api/figures";
import { drawnCanvas } from "./liveTickSteps";

/** What the canvas drew, as an export asks about it. */
export interface LiveTickSteps {
  /** The plot window the canvas drew (the focused one). */
  windowId: string | null;
  /** The major tick increments drawn. */
  x?: number;
  y?: number;
  y2?: number;
  /** The x tick labels as drawn (uPlot's own array): a date axis' export steps by their width. */
  xLabels?: readonly (string | null)[] | null;
  /** The tick positions as drawn: a date, clock or probability axis' export takes them. */
  xAt?: readonly (number | null)[] | null;
  yAt?: readonly (number | null)[] | null;
  y2At?: readonly (number | null)[] | null;
}

/** The smallest positive gap between drawn ticks (a broken axis' splits
 *  skip the elided stretch, so the first gap alone is not the increment). */
export function drawnIncrement(splits: readonly (number | null | undefined)[] | null | undefined): number | undefined {
  let best = Infinity;
  const v = (splits ?? []).filter((s): s is number => s != null && Number.isFinite(s));
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    if (d > 0 && d < best) best = d;
  }
  return Number.isFinite(best) ? Number(best.toPrecision(12)) : undefined;
}

/** The increments the canvas of window `windowId` drew, or null. Only the
 *  exports OF that window's own view ask (review N1): Stage Export / Copy and
 *  the Publication preview of it. Batch, report and every other figure of
 *  the same dataset never do -- the shared spec builder adds no hint. */
export function readLiveTickSteps(windowId: string | null | undefined): LiveTickSteps | null {
  if (!windowId || drawnCanvas?.windowId !== windowId) return null;
  const { axes } = drawnCanvas;
  // uPlot's axis defaults name the scales: "x" on the first, "y" on the second.
  const [xAt, yAt, y2At] = ["x", "y", "y2"].map((k) => axes.find((a) => a.scale === k)?._splits);
  return { windowId, x: drawnIncrement(xAt), y: drawnIncrement(yAt), y2: drawnIncrement(y2At), xAt, yAt, y2At, xLabels: axes[0]?._values };
}

/** The hints for an export of window `windowId` showing `document`: its
 *  canvas' drawn increments, unless the document is frozen (it draws its own
 *  snapshot) or a SAVED editable figure (PR #713 e2e). A saved figure renders
 *  from its document alone, so its Stage export and Publication preview send
 *  the same request as the Graph Builder session it was saved from and as
 *  any later reopen, whatever the canvas drew. */
export function windowTickHints(
  editableFigures: readonly { id: string }[] | undefined,
  windowId: string | null | undefined,
  shown: { id: string; data: { mode: string } },
): LiveTickSteps | null {
  if (shown.data.mode === "frozen" || editableFigures?.some((f) => f.id === shown.id)) return null;
  return readLiveTickSteps(windowId);
}

const DATE_MODES = new Set(["date", "time", "datetime"]);

/** `spec` with a hint for each AUTOMATIC increment on a linear, numeric axis.
 *  A typed increment, a log / reciprocal axis, a date or category axis, and
 *  the paneled layouts (facets, X breaks, polar, encodings), whose panels pick
 *  their own, get none; nor does a Y2 increment without Y2 series. (A Y break,
 *  probability or custom-tick axis gets one, which the backend's own locator
 *  for that axis then replaces.) */
export function withLiveTickHints(spec: FigureSpec, drawn: LiveTickSteps | null | undefined): FigureSpec {
  if (!drawn || spec.facets?.length || spec.polar || spec.encoding || spec.overrides?.x_breaks?.length) return spec;
  const xKey = typeof spec.x_key === "number" ? spec.x_key : null;
  const catX = xKey != null && spec.dataset.cat_levels?.[xKey] != null;
  const auto = (step: number | null | undefined, scale: string | undefined, fmt: { mode?: string } | undefined, value: number | undefined) =>
    step == null && (scale ?? "linear") === "linear" && !DATE_MODES.has(fmt?.mode ?? "auto") && value !== undefined;
  const out: FigureSpec = { ...spec };
  // Typed ticks lie between the automatic ones and say nothing about their increment.
  const own = (value: number | undefined, at: LiveTickSteps["xAt"], fmt: FigureSpec["x_fmt"]) =>
    fmt?.custom?.origin ? drawnIncrement(at?.filter((v) => !fmt.custom!.at.includes(v!))) : value;
  const [dx, dy, dy2] = [own(drawn.x, drawn.xAt, spec.x_fmt), own(drawn.y, drawn.yAt, spec.y_fmt), own(drawn.y2, drawn.y2At, spec.y2_fmt)];
  const mode = spec.x_fmt?.mode ?? "auto";
  const dated = DATE_MODES.has(mode) || (mode === "auto" && (xFlagTime(spec.dataset.metadata)?.kind === "date" || spec.x_time?.kind === "date"));
  const labelChars = Math.max(0, ...(drawn.xLabels ?? []).map((v) => v?.replace(/^[\d-]{10} (?=\d\d:)/, "").length ?? 0)); // as `xTickSpace` counts it
  if (dated && labelChars) out.x_fmt = { mode: "auto", digits: 2, ...spec.x_fmt, labelChars };
  if (!catX && auto(spec.x_step, spec.x_scale, spec.x_fmt, dx)) out.x_step_hint = dx;
  if (auto(spec.y_step, spec.y_scale, spec.y_fmt, dy)) out.y_step_hint = dy;
  if (spec.y2_keys?.length && auto(spec.y2_step, spec.y2_scale, spec.y2_fmt, dy2)) out.y2_step_hint = dy2;
  // A date, clock or probability axis picks its ticks from its length: send the positions drawn.
  const meta = spec.dataset.metadata, labels = spec.dataset.labels;
  const timeCols = (keys: (number | string)[]) => keys.length > 0 && keys.every((k) => typeof k === "number" && flagKind(meta, labels, k) !== null);
  const at = (splits: LiveTickSteps["xAt"], timed: boolean, step: number | null | undefined, fmt: { mode?: string; prob?: string | null } | undefined) => {
    const v = (splits ?? []).filter((t): t is number => t != null && Number.isFinite(t));
    return step == null && v.length > 1 && v.length <= 200 && (timed || DATE_MODES.has(fmt?.mode ?? "") || fmt?.mode === "clock" || !!fmt?.prob) ? v : undefined;
  };
  const left = (spec.y_keys ?? []).filter((k) => !spec.y2_keys?.includes(k) && !spec.y_axes?.some((a) => (a.keys as (number | string)[]).includes(k)));
  const xAt = at(drawn.xAt, dated || (mode === "auto" && xFlagTime(meta)?.kind === "time") || !!spec.x_time, spec.x_step, spec.x_fmt);
  const yAt = at(drawn.yAt, !!spec.y_time || timeCols(left), spec.y_step, spec.y_fmt);
  const y2At = spec.y2_keys?.length ? at(drawn.y2At, !!spec.y2_time || timeCols(spec.y2_keys), spec.y2_step, spec.y2_fmt) : undefined;
  if (xAt) out.x_ticks_at = xAt;
  if (yAt) out.y_ticks_at = yAt;
  if (y2At) out.y2_ticks_at = y2At;
  return out;
}

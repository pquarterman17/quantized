// Frame-rect bridge (decode #52 — faithful in-frame legend placement). Origin
// legends are FRAME-anchored (a fraction of the plot's axes rect), but the DOM
// legend (`PlotLegend`) is a sibling of the uPlot canvas inside `.qzk-stage`,
// so it can't know where the frame sits until uPlot lays out — and the frame
// moves on resize AND on gutter changes (tick-label width shifts on zoom).
//
// This tiny uPlot plugin publishes the current frame rect (relative to the
// enclosing `.qzk-stage`) as CSS custom properties on that stage element, so
// `PlotLegend` positions a frame-anchored legend at `frameLeft + frameWidth*fx`
// via pure `calc()` — the browser recomputes as the vars change, with ZERO
// React re-renders on resize/zoom. No store bridge, no ref plumbing.
//
// DPR: the rect is read from `u.over.getBoundingClientRect()` — CSS pixels,
// devicePixelRatio-independent — NOT `u.bbox`, which is CANVAS pixels (× DPR)
// and would place the DOM overlay at the wrong spot on a HiDPI display (the
// same CSS-px-vs-canvas-px distinction `lib/pointGesture.ts` documents).

import type uPlot from "uplot";
import { isHtml } from "./ownDocument";

/** The plot frame (`u.over`) as {left, top, width, height} in CSS px, relative
 *  to a container's own client rect. Pure: both rects come from
 *  `getBoundingClientRect()`. */
export interface FrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Frame rect relative to a container — `over` minus the container's origin.
 *  Both args are CSS-pixel rects (getBoundingClientRect), so the result is the
 *  CSS-px offset a DOM sibling needs; no DPR scaling is involved. */
export function frameRect(over: DOMRect, container: DOMRect): FrameRect {
  return {
    left: over.left - container.left,
    top: over.top - container.top,
    width: over.width,
    height: over.height,
  };
}

/** The CSS custom properties the plugin publishes on the stage element; read
 *  by `frameAnchorStyle` (and any future frame-anchored chrome). */
export const FRAME_VARS = {
  left: "--qz-frame-left",
  top: "--qz-frame-top",
  width: "--qz-frame-width",
  height: "--qz-frame-height",
} as const;

/** Inline style placing a box's TOP-LEFT at frame fraction `[fx, fy]`
 *  (fx rightward from the frame's left, fy DOWNWARD from its top — the
 *  `PlotView.legendFrameXY` convention). Pure `calc()` over the published CSS
 *  vars, so it needs no JS recompute on resize/zoom. The var fallbacks (the
 *  stage's own box) apply only for the one frame before the plugin first fires
 *  or when there is no uPlot frame at all. */
export function frameAnchorStyle([fx, fy]: [number, number]): {
  left: string;
  top: string;
  right: "auto";
  bottom: "auto";
  "--lg-n"?: number;
  "--lg-a"?: number;
} {
  // `fy < 0`: a legend ABOVE the frame (`legend_above`): -fy columns, its left edge, centre or right edge (fx 0, 0.5, 1) on the frame's.
  return {
    ...(fy < 0 && { "--lg-n": -fy, "--lg-a": fx }), // shell.css stands the box over the frame
    // FRAME_VARS' names written out: this module is eager, and the literals are shorter in the bundle.
    left: `calc(var(--qz-frame-left, 0px) + var(--qz-frame-width, 100%) * ${fx})`,
    top: `calc(var(--qz-frame-top, 0px) + var(--qz-frame-height, 100%) * ${Math.max(fy, 0)})`,
    right: "auto",
    bottom: "auto",
  };
}

/** Write the frame rect onto the stage element's CSS custom properties. Pure
 *  DOM side-effect; exported for unit testing with a mocked element. */
export function publishFrameVars(stage: HTMLElement, r: FrameRect): void {
  for (const k in FRAME_VARS) stage.style.setProperty(FRAME_VARS[k as keyof FrameRect], `${r[k as keyof FrameRect]}px`);
}

/** uPlot plugin: on layout (ready), resize (setSize) and every redraw (draw —
 *  catches zoom/pan gutter shifts), publish the frame rect as CSS vars on the
 *  nearest `.qzk-stage` ancestor (or `.qzk-bg-stage`: an unfocused window's
 *  host, which draws a read-only legend — gap audit 2 #3). No-op when there is
 *  no such ancestor (MultiPanel / inset hosts, jsdom without layout) — those
 *  never mount a frame-anchored legend, so nothing reads the vars. */
export function frameVarsPlugin(stageSelector = ".qzk-stage,.qzk-bg-stage"): uPlot.Plugin {
  const publish = (u: uPlot): void => {
    const stage = u.root.closest(stageSelector);
    if (!isHtml(stage)) return;
    publishFrameVars(stage, frameRect(u.over.getBoundingClientRect(), stage.getBoundingClientRect()));
    // An "auto" legend's corner / outside column (plot audit round 2) and the
    // tool readout's corner (round 4, legend or not), on demand.
    // Runs on every draw, so no runLazy busy op; a failed chunk load leaves the
    // legend in its CSS default corner, which is still a usable legend. The
    // corner is kept current under a FIXED legend too (round 3): switching to
    // auto draws nothing, and used to show the corner of an older plot.
    void import("./legendAutoPlace").then((m) => m.placeLegend(u, stage)).catch(() => undefined);
  };
  return { hooks: { ready: publish, setSize: publish, draw: publish } };
}

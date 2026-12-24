// Pure geometry helpers for the floating workshop `ToolWindow`
// (GUI_INTERACTION_PLAN #10 — "floating workshops recoverable"): the clamp
// math shared by drag-end, viewport-resize, and .dwk-restore clamping, plus
// the persisted-layout shape and its untrusted-input validator. Kept
// dependency-free (no store, no DOM) so it's unit-testable in isolation —
// `components/overlays/ToolWindow.tsx` and `store/toolwindows.ts` both build
// on this.

import { isElement } from "./ownDocument";
export interface ToolWindowLayout {
  x: number;
  y: number;
  width: number;
  /** null = auto/content-sized (the user has never dragged a resize handle). */
  height: number | null;
  collapsed: boolean;
}

/** Fallback title-bar height used before the real DOM element is measured
 *  (initial mount, or a DOM-less unit test) — close to the rendered
 *  `.qzk-win-title`'s padding + line height (shell.css). */
export const TITLE_BAR_HEIGHT = 32;

/** The status bar's height (shell.css: .qzk-app's last grid row). A floating
 *  window's title bar is clamped above it, never under it (UX-F). */
export const STATUS_BAR_HEIGHT = 24;

/** Pointer travel (px) that turns a press on a DOCKED title bar into a drag
 *  that floats the window (UX-F, store/toolDock.ts). */
export const UNDOCK_DRAG = 6;

export const MIN_WIDTH = 200;
export const MIN_HEIGHT = 120;

function clampAxis(pos: number, size: number, viewport: number): number {
  if (!Number.isFinite(viewport) || viewport <= 0) return pos;
  // A window/title-bar as big as (or bigger than) the viewport can't have
  // BOTH edges on-screen at once — pin to the origin (best effort) rather
  // than picking an arbitrary negative offset.
  if (size >= viewport) return 0;
  return Math.min(Math.max(pos, 0), viewport - size);
}

/** Clamp a window's top-left so its ENTIRE title bar — the full window
 *  WIDTH, `titleBarHeight` tall — stays inside `viewport`, never just the
 *  top-left corner (the pre-#10 behavior). Applies on drag end and on every
 *  viewport resize, so a window can never end up with its title bar
 *  unreachable. */
export function clampToolWindowPos(
  x: number,
  y: number,
  width: number,
  titleBarHeight: number,
  viewport: { width: number; height: number },
): { x: number; y: number } {
  return {
    x: clampAxis(x, width, viewport.width),
    y: clampAxis(y, titleBarHeight, viewport.height),
  };
}

/** A window that has never been dragged/resized/collapsed — the component's
 *  own `x`/`y`/`width` props, verbatim. "Reset window positions" restores
 *  every persisted entry back to exactly this shape (per-id, via each
 *  ToolWindow's own default props). */
export function defaultToolWindowLayout(x: number, y: number, width: number): ToolWindowLayout {
  return { x, y, width, height: null, collapsed: false };
}

/** The gap kept under a floating window: the status bar plus 8px (shell.css's
 *  `.qzk-win` max-height cap is `100% - top - 32px`; keep the two in step). */
export const WINDOW_BOTTOM_GAP = STATUS_BAR_HEIGHT + 8;

export type ToolResizeEdge = "n" | "e" | "s" | "w" | "ne" | "nw" | "se" | "sw";
type Box = { x: number; y: number; width: number; height: number };

/** The geometry of a resize drag from `edge` by (`dx`, `dy`) from `start`,
 *  clamped to the viewport: never below MIN_WIDTH x MIN_HEIGHT, never past the
 *  left/right/top viewport edge, never taller than the room below the window
 *  (the CSS cap, so no part of the drag is a dead zone). A west/north drag keeps
 *  the opposite edge fixed. `minWidth` (default MIN_WIDTH) lets a frame whose title bar
 *  needs more room (the layout's dock buttons) raise the floor. Pure: the grip hook and its tests call it. */
export function resizeToolWindow(start: Box, edge: ToolResizeEdge, dx: number, dy: number, viewport: { width: number; height: number }, minWidth = MIN_WIDTH): Box {
  const out = { ...start };
  if (edge.includes("e")) out.width = Math.min(Math.max(minWidth, start.width + dx), Math.max(minWidth, viewport.width - start.x));
  if (edge.includes("w")) {
    const right = start.x + start.width;
    out.width = Math.min(Math.max(minWidth, start.width - dx), Math.max(minWidth, right));
    out.x = right - out.width;
  }
  if (edge.includes("s")) out.height = Math.min(Math.max(MIN_HEIGHT, start.height + dy), Math.max(MIN_HEIGHT, viewport.height - start.y - WINDOW_BOTTOM_GAP));
  if (edge.includes("n")) {
    const bottom = start.y + start.height;
    out.height = Math.min(Math.max(MIN_HEIGHT, start.height - dy), Math.max(MIN_HEIGHT, bottom));
    out.y = bottom - out.height;
  }
  return out;
}

/** `layout` with its explicit size held inside the viewport (a size is never
 *  persisted larger than the screen it was set on). `anchored` also caps it by
 *  the room right of / below the window (keyboard resize, like a drag); the
 *  default only caps it by the viewport (drag end, viewport resize), so moving a
 *  window never shrinks it for good. An auto height (null) stays auto. */
export function clampToolWindowSize(layout: ToolWindowLayout, viewport: { width: number; height: number }, anchored = false): ToolWindowLayout {
  if (!(viewport.width > 0 && viewport.height > 0)) return layout;
  const maxW = Math.max(MIN_WIDTH, anchored ? viewport.width - layout.x : viewport.width);
  const maxH = Math.max(MIN_HEIGHT, viewport.height - (anchored ? layout.y : 0) - WINDOW_BOTTOM_GAP);
  const width = Math.min(layout.width, maxW);
  const height = layout.height === null ? null : Math.min(layout.height, maxH);
  return width === layout.width && height === layout.height ? layout : { ...layout, width, height };
}

/** How far one arrow-key press moves or resizes a window, in CSS px (R3). */
export const KEY_STEP = 10;

const ARROW_STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** The keyboard twin of the title-bar drag (arrows) and the resize grip
 *  (Shift+arrows), for a focused title bar (residual R3). `renderedHeight` is
 *  the frame's measured height, used when an auto-sized window first gets an
 *  explicit one. `null` for a key this does not own, or for a resize while
 *  collapsed (the grip is not shown then either). Position is NOT clamped
 *  here: the caller clamps it to the viewport exactly as a drag end does. */
export function keyboardLayout(
  layout: ToolWindowLayout,
  key: string,
  resize: boolean,
  renderedHeight: number,
): ToolWindowLayout | null {
  const step = ARROW_STEP[key];
  if (!step) return null;
  const [dx, dy] = step;
  if (!resize) return { ...layout, x: layout.x + dx * KEY_STEP, y: layout.y + dy * KEY_STEP };
  if (layout.collapsed) return null;
  if (dx !== 0) return { ...layout, width: Math.max(MIN_WIDTH, layout.width + dx * KEY_STEP) };
  return { ...layout, height: Math.max(MIN_HEIGHT, (layout.height ?? renderedHeight) + dy * KEY_STEP) };
}

/** Is `target` inside the ToolWindow mounted with this `id`? The same "focus
 *  is inside this frame" test ToolWindow's own Escape surface makes, for a
 *  panel hook that renders the window but cannot reach its frame's ref
 *  (residual R11). The frame carries `data-tool-window={id}` for this. */
export function isInsideToolWindow(target: EventTarget | null, id: string): boolean {
  if (!isElement(target)) return false;
  return target.closest("[data-tool-window]")?.getAttribute("data-tool-window") === id;
}

/** Validate one persisted layout entry from an untrusted `.dwk` — anything
 *  malformed degrades to `null` (the caller drops the key entirely, so that
 *  window falls back to its own component default props rather than
 *  restoring garbage). */
function sanitizeOne(v: unknown): ToolWindowLayout | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.x !== "number" || !Number.isFinite(o.x)) return null;
  if (typeof o.y !== "number" || !Number.isFinite(o.y)) return null;
  if (typeof o.width !== "number" || !Number.isFinite(o.width) || o.width < MIN_WIDTH) return null;
  const height =
    typeof o.height === "number" && Number.isFinite(o.height) && o.height >= MIN_HEIGHT ? o.height : null;
  const collapsed = o.collapsed === true;
  return { x: o.x, y: o.y, width: o.width, height, collapsed };
}

/** Validate + clamp a persisted `toolWindowLayout` map from a `.dwk`
 *  (GUI_INTERACTION_PLAN #10 item 3): drops malformed entries, and clamps
 *  every surviving position to `viewport` — a workspace saved on a big
 *  monitor must stay reachable on a laptop. `viewport` defaults to the real
 *  browser window so callers only need to override it in tests. */
export function sanitizeToolWindowLayout(
  v: unknown,
  viewport: { width: number; height: number } = {
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  },
): Record<string, ToolWindowLayout> {
  if (typeof v !== "object" || v === null) return {};
  const out: Record<string, ToolWindowLayout> = {};
  for (const [id, raw] of Object.entries(v as Record<string, unknown>)) {
    const layout = sanitizeOne(raw);
    if (!layout) continue;
    const { x, y } = clampToolWindowPos(layout.x, layout.y, layout.width, TITLE_BAR_HEIGHT, viewport);
    out[id] = { ...layout, x, y };
  }
  return out;
}

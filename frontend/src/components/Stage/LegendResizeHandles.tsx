import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

import { handPlace } from "../../lib/legendHand";
import { dropSpot, hush, leastSize } from "../../lib/legendSettle";
import { commitLegendBounds, fitLegendToContents } from "../../store/legendResize";
import { useApp } from "../../store/useApp";

export type LegendResizeEdge = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
export interface LegendRect { left: number; top: number; width: number; height: number }

const HANDLES: readonly LegendResizeEdge[] = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const MIN_W = 96;
const MIN_H = 40;
const DRAG_THRESHOLD = 3;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** Resize one or two edges while keeping the opposite edges fixed. The box stops at its longest word (`minW`) and at the lines its names
 *  take (`rows`, at a width): made narrower it gets higher, and it stops where that would leave the stage. A side edge
 *  changes the height of a box as high as its rows with them. */
export function resizeLegendRect(
  start: LegendRect,
  edge: LegendResizeEdge,
  dx: number,
  dy: number,
  bounds: { width: number; height: number },
  leastW = 0,
  rows: (width: number) => number = () => 0,
): LegendRect {
  const minW = Math.min(Math.max(MIN_W, leastW), bounds.width);
  const minH = Math.min(MIN_H, bounds.height);
  const startLeft = clamp(start.left, 0, Math.max(0, bounds.width - minW));
  const startTop = clamp(start.top, 0, Math.max(0, bounds.height - minH));
  let left = startLeft;
  let top = startTop;
  let right = clamp(start.left + start.width, startLeft + minW, bounds.width);
  let bottom = clamp(start.top + start.height, startTop + minH, bounds.height);
  if (edge.includes("w")) left = clamp(startLeft + dx, 0, right - minW);
  if (edge.includes("e")) right = clamp(right + dx, left + minW, bounds.width);
  if (edge.includes("n")) top = clamp(startTop + dy, 0, bottom - minH);
  if (edge.includes("s")) bottom = clamp(bottom + dy, top + minH, bounds.height);
  let need = rows(right - left);
  while (need > bounds.height && right - left < bounds.width) { // wider again: at this width the names have no room on the stage
    if (edge.includes("w")) left = Math.max(0, left - 8);
    else right = Math.min(bounds.width, right + 8);
    if (left === 0 || right === bounds.width) [left, right] = [Math.max(0, left - 8), Math.min(bounds.width, right + 8)];
    need = rows(right - left);
  }
  need = Math.min(need, bounds.height);
  const asRows = edge.length === 1 && "ew".includes(edge) && start.height <= rows(start.width) + 1; // no free height: it follows its rows
  if (asRows) bottom = top + Math.max(minH, need);
  if (bottom - top < need || bottom > bounds.height) {
    if (edge.includes("n")) top = Math.max(0, bottom - need);
    bottom = Math.min(bounds.height, top + need);
    top = Math.min(top, bottom - need);
  }
  return { left, top, width: right - left, height: bottom - top };
}

interface Gesture {
  edge: LegendResizeEdge;
  pointerId: number;
  x: number;
  y: number;
  start: LegendRect;
  bounds: { width: number; height: number };
  original: { left: string; top: string; right: string; bottom: string; width: string; height: string; transform: string; margin: string };
  latest: LegendRect | null;
  /** From the first move: the width of its longest word, and what says again how the box was fitted before. */
  leastW: number;
  undo: (() => void) | null;
}

interface Props { boxRef: RefObject<HTMLDivElement | null> }

export default function LegendResizeHandles({ boxRef }: Props) {
  const legendSize = useApp((s) => s.legendSize);
  const gestureRef = useRef<Gesture | null>(null);
  const previewRafRef = useRef<number | null>(null);

  const cancelPreview = () => {
    if (previewRafRef.current !== null) cancelAnimationFrame(previewRafRef.current);
    previewRafRef.current = null;
  };

  useEffect(() => () => {
    cancelPreview();
    const gesture = gestureRef.current;
    if (gesture && boxRef.current) Object.assign(boxRef.current.style, gesture.original);
    gesture?.undo?.();
    gestureRef.current = null;
  }, [boxRef]);

  const onStart = (edge: LegendResizeEdge, e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const box = boxRef.current;
    const parent = box?.parentElement;
    if (!box || !parent) return;
    const rect = box.getBoundingClientRect();
    const bounds = parent.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    e.preventDefault();
    e.stopPropagation();
    gestureRef.current = {
      edge, pointerId: e.pointerId, x: e.clientX, y: e.clientY,
      start: { left: rect.left - bounds.left, top: rect.top - bounds.top, width: rect.width, height: rect.height },
      bounds: { width: bounds.width, height: bounds.height }, latest: null, leastW: 0, undo: null,
      original: {
        left: box.style.left, top: box.style.top, right: box.style.right,
        bottom: box.style.bottom, width: box.style.width, height: box.style.height,
        transform: box.style.transform, margin: box.style.margin,
      },
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onMove = (e: ReactPointerEvent) => {
    const gesture = gestureRef.current;
    const box = boxRef.current;
    if (!gesture || !box || gesture.pointerId !== e.pointerId) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    // The threshold only gates the START: once resizing, every move counts,
    // including one back to within a few px of where the drag began.
    if (!gesture.latest && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!gesture.undo) { // a box the user sizes has one layout, at its own text size
      gesture.undo = hush(box.parentElement!);
      gesture.leastW = leastSize(box).width;
    }
    const next = resizeLegendRect(
      gesture.start, gesture.edge, dx, dy, gesture.bounds, gesture.leastW, (width) => leastSize(box, width).height,
    );
    gesture.latest = next;
    if (previewRafRef.current === null) previewRafRef.current = requestAnimationFrame(() => {
      previewRafRef.current = null;
      const latest = gestureRef.current?.latest;
      if (!latest || !boxRef.current) return;
      Object.assign(boxRef.current.style, {
        left: `${latest.left}px`, top: `${latest.top}px`, right: "auto", bottom: "auto",
        width: `${latest.width}px`, height: `${latest.height}px`,
        transform: "none", margin: "0", // the measured box: a legend above its frame is shifted by the stylesheet
      });
    });
  };

  const finish = (e: ReactPointerEvent, commit: boolean) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    gestureRef.current = null;
    cancelPreview();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (commit && gesture.latest) {
      const stage = boxRef.current?.parentElement;
      if (!stage) return;
      // The preview's px styles go first: React then writes only what the new placement changes.
      Object.assign(boxRef.current!.style, gesture.original);
      const origin = stage.getBoundingClientRect(), { left, top, width, height } = gesture.latest;
      commitLegendBounds(() => {
        const at = dropSpot(stage, origin.left + left, origin.top + top, width, height);
        return handPlace(at.left, at.top, width, height, stage);
      }, [width, height]);
    } else {
      if (boxRef.current) Object.assign(boxRef.current.style, gesture.original);
      gesture.undo?.();
    }
  };

  return HANDLES.map((edge) => (
    <span
      key={edge}
      className={`qzk-legend-resize qzk-legend-resize-${edge}`}
      aria-hidden="true"
      title={`Resize legend (${edge}) · double-click to fit contents`}
      onPointerDown={(event) => onStart(edge, event)}
      onPointerMove={onMove}
      onPointerUp={(event) => finish(event, true)}
      onPointerCancel={(event) => finish(event, false)}
      onLostPointerCapture={(event) => finish(event, false)}
      onDoubleClick={() => { if (legendSize) fitLegendToContents(); }}
    />
  ));
}

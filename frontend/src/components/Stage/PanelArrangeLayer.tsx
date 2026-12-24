// "Arrange panels" on an imported page (docs/panels_own_contract.md, section 11): a layer over the page's frames, portalled into the
// stage's page text layer, whose frames are the panels' plot areas in host pixels. Drag a frame to move it, drag a handle to resize
// it; both snap to the edges, centres and equal gaps of the others (hold Shift for none); arrow keys nudge the picked frame (Shift
// for ten times as far); Enter or the "Place..." button types the numbers. A drag is one write at its release: one undo step.
// Frames are page fractions (`PanelView.place`), so what is dragged here is exactly what "Export page" places.

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import type { SpatialPanel } from "../../lib/multipanel";
import { placeIssue, placeOfRect, type PlaceRect } from "../../lib/panelPlace";
import { nudge, snapMove, snapResize, type Edge, type Snapped } from "../../lib/panelPlaceSnap";
import type { FrameRect } from "../../lib/panelLayout";
import { openFigureDialog } from "../../store/figureDialogs";
import { clearPanelPlace, setPanelPlace } from "../../store/panelArrange";
import { Button } from "../primitives/ButtonSelect";

interface Props {
  /** The panels as drawn (the resolver's output) with their keys, and `frames` their plot areas in host pixels, in the same order. */
  panels: readonly SpatialPanel[];
  keys: readonly string[];
  frames: readonly FrameRect[];
  /** Origin's own frame of each panel (`pageRect` before any place): an edit that lands back on it is no override. */
  bases: readonly (PlaceRect | undefined)[];
  onDone: () => void;
}

/** Screen pixels within which a frame snaps. */
const SNAP_PX = 6;
const NUDGE = 0.001; // 0.1 % of the page's longer side; Shift: ten times as far
const HANDLES: { edges: Edge[]; style: CSSProperties; cursor: string }[] = [
  { edges: ["l", "t"], style: { left: -4, top: -4 }, cursor: "nwse-resize" },
  { edges: ["t"], style: { left: "calc(50% - 4px)", top: -4 }, cursor: "ns-resize" },
  { edges: ["r", "t"], style: { right: -4, top: -4 }, cursor: "nesw-resize" },
  { edges: ["r"], style: { right: -4, top: "calc(50% - 4px)" }, cursor: "ew-resize" },
  { edges: ["r", "b"], style: { right: -4, bottom: -4 }, cursor: "nwse-resize" },
  { edges: ["b"], style: { left: "calc(50% - 4px)", bottom: -4 }, cursor: "ns-resize" },
  { edges: ["l", "b"], style: { left: -4, bottom: -4 }, cursor: "nesw-resize" },
  { edges: ["l"], style: { left: -4, top: "calc(50% - 4px)" }, cursor: "ew-resize" },
];

interface Drag { i: number; edges: Edge[] | null; x0: number; y0: number; start: PlaceRect; now: Snapped | null }

export default function PanelArrangeLayer({ panels, keys, frames, bases, onDone }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  // page fractions <-> host pixels, read off any panel's frame and its page rect (every panel stands in the same page)
  const ref = panels.findIndex((p, i) => p.pageRect && frames[i] && frames[i].width > 0 && p.pageRect.width > 0);
  if (ref < 0) return null;
  const r0 = panels[ref].pageRect!;
  const f0 = frames[ref];
  const sx = f0.width / r0.width;
  const sy = f0.height / r0.height;
  const ox = f0.left - r0.left * sx;
  const oy = f0.top - r0.top * sy;
  const aspect = panels[ref].pageAspect ?? sx / sy;
  const rects = panels.map((p) => (p.pageRect ? placeOfRect(p.pageRect) : null));
  const px = (p: PlaceRect) => ({ left: ox + p[0] * sx, top: oy + p[1] * sy, width: p[2] * sx, height: p[3] * sy });
  const set = (d: Drag | null) => { dragRef.current = d; setDrag(d); };

  const commit = (i: number, rect: PlaceRect, label: string) => {
    setPanelPlace(keys[i], rect, bases[i], label); // a refused place says why in the status line
  };
  const others = (i: number): PlaceRect[] => rects.flatMap((r, j) => (j !== i && r ? [r] : []));

  const down = (e: PointerEvent<HTMLElement>, i: number, edges: Edge[] | null) => {
    const start = rects[i];
    if (!start || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setPicked(keys[i]);
    set({ i, edges, x0: e.clientX, y0: e.clientY, start, now: null });
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.x0) / sx;
    const dy = (e.clientY - d.y0) / sy;
    const tol = { x: SNAP_PX / sx, y: SNAP_PX / sy };
    const now = d.edges
      ? snapResize(d.start, d.edges, dx, dy, others(d.i), tol, !e.shiftKey)
      : snapMove(d.start, dx, dy, others(d.i), tol, !e.shiftKey);
    const r = now.rect;
    if (!d.edges) { r[0] = Math.max(0, Math.min(r[0], 1 - r[2] / 2)); r[1] = Math.max(0, Math.min(r[1], 1 - r[3] / 2)); } // at least half stays on the page
    set({ ...d, now });
  };
  const up = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    set(null);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (!d?.now || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return; // a click picks, it moves nothing
    commit(d.i, d.now.rect, d.edges ? "resize panel" : "move panel");
  };
  const key = (e: KeyboardEvent<HTMLElement>, i: number) => {
    const r = rects[i];
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (dragRef.current) set(null);
      else onDone();
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      openFigureDialog({ kind: "panels", tab: "Place", key: keys[i] });
    } else if (r) {
      const next = nudge(r, e.key, NUDGE * (e.shiftKey ? 10 : 1), aspect);
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      if (placeIssue(next) === null) commit(i, next, "move panel");
    }
  };

  // smaller frames on top, so a small one stands over a big one it overlaps stays reachable
  const order = panels.map((_p, i) => i).sort((a, b) => (rects[b] ? rects[b]![2] * rects[b]![3] : 0) - (rects[a] ? rects[a]![2] * rects[a]![3] : 0));
  const pickedIndex = picked ? keys.indexOf(picked) : -1;
  return (
    <div data-testid="panel-arrange" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 5 }}>
      <Button type="button" style={{ position: "absolute", right: 6, top: 6, pointerEvents: "auto" }} title="Rows and columns with ratios and spans" onClick={() => openFigureDialog({ kind: "panels", tab: "Grid" })}>Grid…</Button>
      {order.map((i) => {
        const rect = drag?.i === i && drag.now ? drag.now.rect : rects[i];
        if (!rect) return null;
        const b = px(rect);
        const on = keys[i] === picked;
        return (
          <div
            key={keys[i]}
            role="button"
            tabIndex={0}
            aria-label={`Panel ${i + 1} frame`}
            data-panel-frame={keys[i]}
            style={{ position: "absolute", ...b, pointerEvents: "auto", cursor: "move", touchAction: "none", boxSizing: "border-box", border: `${on ? 2 : 1}px dashed var(--accent)`, background: on ? "color-mix(in srgb, var(--accent) 12%, transparent)" : "transparent", outline: "none" }}
            onPointerDown={(e) => down(e, i, null)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => set(null)}
            onFocus={() => setPicked(keys[i])}
            onKeyDown={(e) => key(e, i)}
            onDoubleClick={() => openFigureDialog({ kind: "panels", tab: "Place", key: keys[i] })}
          >
            <span className="qzk-ds-meta" style={{ position: "absolute", left: 4, top: 2, pointerEvents: "none" }}>{i + 1}</span>
            {on && HANDLES.map((h) => (
              <span
                key={h.edges.join("")}
                data-handle={h.edges.join("")}
                style={{ position: "absolute", width: 8, height: 8, background: "var(--accent)", cursor: h.cursor, ...h.style }}
                onPointerDown={(e) => down(e, i, h.edges)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => set(null)}
              />
            ))}
          </div>
        );
      })}
      {drag?.now?.guides.x.map((g) => <div key={`x${g}`} style={{ position: "absolute", left: ox + g * sx, top: 0, bottom: 0, width: 0, borderLeft: "1px solid var(--accent)" }} />)}
      {drag?.now?.guides.y.map((g) => <div key={`y${g}`} style={{ position: "absolute", top: oy + g * sy, left: 0, right: 0, height: 0, borderTop: "1px solid var(--accent)" }} />)}
      <div className="qzk-glass" style={{ position: "absolute", left: 8, bottom: 8, display: "flex", gap: 6, alignItems: "center", padding: "4px 8px", pointerEvents: "auto" }}>
        <span className="qzk-ds-meta" title="Drag a frame to move it and a handle to resize it; Shift while dragging: no snapping; arrow keys nudge the picked frame">Arrange panels</span>
        <button className="qzk-tool-btn" disabled={pickedIndex < 0} title="Type the left, top, width and height of the picked panel" onClick={() => picked && openFigureDialog({ kind: "panels", tab: "Place", key: picked })}>Place…</button>
        <button className="qzk-tool-btn" disabled={pickedIndex < 0} title="Put the picked panel back where Origin has it" onClick={() => picked && clearPanelPlace(picked)}>Origin’s place</button>
        <button className="qzk-tool-btn" title="Leave Arrange panels" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

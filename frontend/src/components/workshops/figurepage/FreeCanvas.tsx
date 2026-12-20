// Free placement on a Figure Page: the page drawn to scale, each panel a frame at its rectangle. Drag a frame to move it, drag a
// handle to resize it; both snap to the grid lines (hold Shift for none), the arrow keys nudge the picked frame (Shift: five times
// as far). A drag is ONE edit, written at its release (one undo step). The rectangle is the panel's plot area as a fraction of the
// page, the same number the export sends, so the frames here are where the export puts the axes. Tick numbers and axis titles fall
// outside the frame, as they do in the export.

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import type { PageSlot } from "../../../lib/figurepageActions";
import type { PageRect } from "../../../lib/pageDocument";
import { defaultRect, gridLines, isPinned, roundRect, slotRect, snapMoveToGrid, snapResizeToGrid, type Edge } from "../../../lib/pageFreePlace";

const SNAP_PX = 6;
const NUDGE = 0.01; // 1 % of the page; Shift five times as far

// Handles sit INSIDE the (clipping) panel so the whole square is drawn and can be pressed; a half outside it was clipped away.
// On a tiny panel they shrink to a quarter of its side, so the body stays reachable.
const MID = "calc(50% - min(4px, 12.5%))";
const HANDLES: { edges: Edge[]; style: CSSProperties; cursor: string }[] = [
  { edges: ["l", "t"], style: { left: 0, top: 0 }, cursor: "nwse-resize" },
  { edges: ["t"], style: { left: MID, top: 0 }, cursor: "ns-resize" },
  { edges: ["r", "t"], style: { right: 0, top: 0 }, cursor: "nesw-resize" },
  { edges: ["r"], style: { right: 0, top: MID }, cursor: "ew-resize" },
  { edges: ["r", "b"], style: { right: 0, bottom: 0 }, cursor: "nwse-resize" },
  { edges: ["b"], style: { left: MID, bottom: 0 }, cursor: "ns-resize" },
  { edges: ["l", "b"], style: { left: 0, bottom: 0 }, cursor: "nesw-resize" },
  { edges: ["l"], style: { left: 0, top: MID }, cursor: "ew-resize" },
];

interface Drag { i: number; edges: Edge[] | null; x0: number; y0: number; start: PageRect; now: PageRect }

interface Props {
  rows: number;
  cols: number;
  slots: readonly PageSlot[];
  labels: readonly string[];
  selected: number | null;
  /** Every panel is pinned (a free page); otherwise only those marked `pinned` are, and the rest are drawn where their cells put them. */
  free: boolean;
  /** The page's width / height, from the style's size and the rows. */
  aspect: number;
  onSelect: (i: number) => void;
  /** Write one panel's rect (null = its grid cell's place); returns why it was refused, or null. */
  onRect: (i: number, rect: PageRect | null, key?: string | null) => string | null;
}

export default function FreeCanvas({ rows, cols, slots, labels, selected, free, aspect, onSelect, onRect }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [note, setNote] = useState(""); // why the last drag was refused
  const dragRef = useRef<Drag | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const lines = gridLines(rows, cols);
  const set = (d: Drag | null) => { dragRef.current = d; setDrag(d); };

  const size = () => {
    const r = box.current?.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? { w: r.width, h: r.height } : null;
  };
  const down = (e: PointerEvent, i: number, edges: Edge[] | null, rect: PageRect) => {
    e.stopPropagation();
    onSelect(i);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    set({ i, edges, x0: e.clientX, y0: e.clientY, start: rect, now: rect });
  };
  const move = (e: PointerEvent) => {
    const d = dragRef.current;
    const px = size();
    if (!d || !px) return;
    const [dx, dy] = [(e.clientX - d.x0) / px.w, (e.clientY - d.y0) / px.h];
    const tol = { x: SNAP_PX / px.w, y: SNAP_PX / px.h };
    const none = { x: [] as number[], y: [] as number[] };
    const L = e.shiftKey ? none : lines;
    const raw = d.edges ? snapResizeToGrid(d.start, d.edges, dx, dy, L, e.shiftKey ? { x: 0, y: 0 } : tol) : snapMoveToGrid(d.start, dx, dy, L, tol);
    set({ ...d, now: keepOnPage(raw, d.edges !== null) }); // a frame stops at the page's edge (the export refuses one that starts off it)
  };
  const up = () => {
    const d = dragRef.current;
    set(null);
    if (d && d.now.some((v, k) => Math.abs(v - d.start[k]) > 1e-9)) setNote(onRect(d.i, roundRect(d.now), null) ?? "");
    else setNote("");
  };
  const key = (e: KeyboardEvent, i: number, rect: PageRect) => {
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation(); // not the global dataset stepper
    const step = NUDGE * (e.shiftKey ? 5 : 1);
    onRect(i, [rect[0] + dir[0] * step, rect[1] + dir[1] * step, rect[2], rect[3]], `rect-${i}-nudge`);
  };

  return (
    <>
    <div
      ref={box}
      role="group"
      aria-label="Page layout"
      style={{ position: "relative", width: "100%", aspectRatio: String(aspect), background: "var(--surface-0, #fff)", border: "1px solid var(--border)", borderRadius: 3, overflow: "hidden", touchAction: "none" }}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {lines.x.slice(1, -1).map((x) => <div key={`x${x}`} style={{ position: "absolute", left: `${x * 100}%`, top: 0, bottom: 0, borderLeft: "1px dashed var(--border)" }} />)}
      {lines.y.slice(1, -1).map((y) => <div key={`y${y}`} style={{ position: "absolute", top: `${y * 100}%`, left: 0, right: 0, borderTop: "1px dashed var(--border)" }} />)}
      {slots.map((slot, i) => {
        if (!slot.source) return null;
        if (!isPinned(slot, free)) { // a panel in its grid cell on a mixed page: shown where the export puts it, not draggable
          const cell = defaultRect(i, rows, cols, slot.span);
          return (
            <div
              key={i}
              data-cell-panel={i}
              role="button"
              tabIndex={0}
              aria-label={`Panel ${labels[i] || i + 1} (in its grid cell): ${slot.source.name}`}
              onPointerDown={(e) => { e.stopPropagation(); onSelect(i); }}
              onFocus={() => onSelect(i)}
              style={{
                position: "absolute", left: `${cell[0] * 100}%`, top: `${cell[1] * 100}%`, width: `${cell[2] * 100}%`, height: `${cell[3] * 100}%`,
                boxSizing: "border-box", border: `1px dashed ${selected === i ? "var(--accent)" : "var(--text-dim)"}`, background: "var(--surface-1)", opacity: 0.6,
                overflow: "hidden", fontSize: 11, padding: "1px 3px",
              }}
            >
              <span className="qz-num" style={{ color: "var(--accent)" }}>{labels[i]}</span>{" "}
              <span style={{ color: "var(--text-dim)", whiteSpace: "nowrap" }}>{slot.source.name}</span>
            </div>
          );
        }
        const rect = drag?.i === i ? drag.now : slotRect(slot, i, rows, cols);
        const sel = selected === i;
        return (
          <div
            key={i}
            data-free-panel={i}
            tabIndex={0}
            role="button"
            aria-label={`Panel ${labels[i] || i + 1}: ${slot.source.name}`}
            onPointerDown={(e) => down(e, i, null, rect)}
            onKeyDown={(e) => key(e, i, rect)}
            onFocus={() => onSelect(i)}
            style={{
              position: "absolute", left: `${rect[0] * 100}%`, top: `${rect[1] * 100}%`, width: `${rect[2] * 100}%`, height: `${rect[3] * 100}%`,
              boxSizing: "border-box", border: `1px solid ${sel ? "var(--accent)" : "var(--text-dim)"}`, background: "var(--surface-1)", opacity: 0.92,
              cursor: "move", overflow: "hidden", fontSize: 11, padding: "1px 3px", zIndex: sel ? 2 : 1,
            }}
          >
            <span className="qz-num" style={{ color: "var(--accent)" }}>{labels[i]}</span>{" "}
            <span style={{ color: "var(--text-dim)", whiteSpace: "nowrap" }}>{slot.source.name}</span>
            {sel && HANDLES.map((h) => (
              <span key={h.edges.join("")} data-handle={h.edges.join("")} onPointerDown={(e) => down(e, i, h.edges, rect)}
                style={{ position: "absolute", width: "min(8px, 25%)", height: "min(8px, 25%)", background: "var(--accent)", cursor: h.cursor, ...h.style }} />
            ))}
          </div>
        );
      })}
    </div>
    {note && <div role="alert" className="qzk-helptext" style={{ color: "var(--danger)" }}>Not moved: {note}.</div>}
    </>
  );
}

/** A frame kept on the page: a move slides it back inside, a resize holds the dragged edge at the page's edge. */
function keepOnPage(r: PageRect, resizing: boolean): PageRect {
  if (!resizing) {
    const w = Math.min(r[2], 1);
    const h = Math.min(r[3], 1);
    return [Math.min(Math.max(r[0], 0), 1 - w), Math.min(Math.max(r[1], 0), 1 - h), w, h];
  }
  const l = Math.max(r[0], 0);
  const t = Math.max(r[1], 0);
  return [l, t, Math.min(r[0] + r[2], 1) - l, Math.min(r[1] + r[3], 1) - t];
}

// One graph layer's box on the plot (origin gap audit 3 #15): placed every
// frame so the layer's rect — an inset graph's PLOT AREA, or the image /
// table itself — lands on `at`, fractions of the main plot frame, exactly
// where the export puts it (`calc/figure_layers.py`). Drag moves it, the
// corner grip resizes it, arrow keys nudge it (Shift: 5%), Delete removes it,
// Enter or a double-click opens its properties; each edit is one undo step.
// On a background window (`windowId`) the edit lands on that window's view
// and the window takes focus afterwards (the frame leaves a press on the box
// alone: `data-inset-box`).

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type uPlot from "uplot";

import type { GraphLayer, LayerAt } from "../../lib/graphLayers";
import { insetBoxRect, movedAt, resizedAt, type PxRect } from "../../lib/inset";
import { autoTableAt } from "../../lib/tableAutoFit";
import { tableSizePx } from "../../lib/fitTableSize";
import { BESIDE_GAP } from "../../lib/tableBeside";
import { besideFor, drawnLabels, plottedPoints, scaleKinds } from "./tableBesideLive";
import { releaseLegendFit, tableLegendPlan } from "./tableLegendLive";
import { fitLabelBoxes, fitLabelCorners } from "../../store/fitAnnotationActions";
import { resolvePlotBg } from "../../lib/uplotOpts";
import { openFigureDialog } from "../../store/figureDialogs";
import { layerNoun, patchLayer, removeLayer } from "../../store/graphLayerEdit";
import type { PlotBg } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import "../../store/tableOwnerClear"; // a results table whose dataset goes loses its curve
import InsetLayerPlot from "./InsetLayerPlot";
import { isDeleteKey } from "../../lib/deleteKey";
import { isHtml } from "../../lib/ownDocument";

const NUDGE = 0.01;
/** The smallest share of its text size an auto table's text shrinks to on a plot too small for it (4.5 px of 9). */
const TEXT_FLOOR = 0.5;

function TableBody({ layer, ink, fill }: { layer: Extract<GraphLayer, { kind: "table" }>; ink: string; fill: string }) {
  const width = Math.max(1, ...layer.rows.map((r) => r.length));
  const cell = { border: `1px solid ${ink}`, padding: "0 3px", textAlign: "center", overflow: "hidden", whiteSpace: "nowrap" } as const;
  return (
    <table style={{ width: "100%", height: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "calc(9px * var(--qz-table-k, 1))", color: ink, background: fill }}>
      <tbody>
        {layer.rows.map((r, i) => (
          <tr key={i}>
            {Array.from({ length: width }, (_, j) => (
              <td key={j} style={{ ...cell, fontWeight: layer.header && i === 0 ? 700 : 400 }}>{r[j] ?? ""}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function GraphLayerBox({
  layer,
  datasets,
  plotRef,
  windowId,
  bg,
  layers = [],
  inPanel,
}: {
  layer: GraphLayer;
  /** Every layer of the plot: a beside-the-plot results table is decided for them together (tableBesideLive). */
  layers?: readonly GraphLayer[];
  datasets: readonly Dataset[];
  plotRef?: RefObject<uPlot | null>;
  windowId?: string;
  bg?: PlotBg;
  /** On one panel of a multi-panel view (Stage/PanelLayers): `plotRef` is that panel, `row` = its siblings narrow with it when a table
   *  stands beside, `beside` = this box takes part in the stage's one beside / legend decision, `locked` = its `at` was re-expressed in the
   *  panel, so a drag or nudge would write the wrong fractions to the plot's layer. */
  inPanel?: { row: boolean; beside: boolean; locked: boolean };
}) {
  const focusWindow = useApp((s) => s.focusWindow);
  const panelRow = inPanel?.row; // the effect below reads these two, not the object (it is new every render)
  const panelBeside = inPanel?.beside;
  useApp((s) => s.theme); // re-ink on a theme switch
  const boxRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLElement | null>(null);
  const atRef = useRef<LayerAt>(layer.at);
  const besideRoomRef = useRef(0); // the width the plot gave up for this table's column (px)
  const dragRoomRef = useRef(0); // ... as it was when the current drag began from beside the plot
  const besideAtRef = useRef<LayerAt | null>(null); // where this auto table stands beside the plot, as frame fractions (null = inside)
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const frameRef = useRef<PxRect | null>(null);
  const dragRef = useRef<{ x: number; y: number; at: LayerAt; mode: "move" | "size" } | null>(null);
  const [dragging, setDragging] = useState(false);
  if (!dragRef.current) atRef.current = layer.at;
  const noun = layerNoun(layer);
  const focusSoon = () => void setTimeout(() => windowId && focusWindow(windowId), 0);
  const commit = (at: LayerAt, history: string) => {
    patchLayer(layer.id, { at }, history, windowId);
    focusSoon();
  };
  const openProps = () => {
    if (windowId) focusWindow(windowId);
    setTimeout(openFigureDialog, 0, { kind: "graphLayer", id: layer.id });
  };

  // Place the box on every frame: the main plot zooms, pans and resizes
  // without telling this overlay. Writes the style only on change.
  useEffect(() => {
    let raf = 0;
    let last: number[] = [];
    let fit: { key: string; at: LayerAt } | null = null; // an auto table's drawn box, kept while nothing it depends on changed
    let textK = 1; // the table's text share now (lib/tableLegendFit)
    const seen: { stage?: HTMLElement; u?: uPlot | null } = {}; // the stage and plot the last frame drew on, for the cleanup
    // An auto legend never sits on a layer (lib/legendObstacles): tell it when this one lands, moves or goes.
    const relegend = () => {
      const u = plotRef?.current;
      const stage = u?.root?.closest(".qzk-stage");
      if (u && isHtml(stage)) void import("../../lib/legendAutoPlace").then((m) => m.placeLegend(u, stage)).catch(() => undefined);
    };
    // This table stands beside the plot or in the user's hand: the legend gets its size and place back, the text its size.
    const unfit = (stageEl: HTMLElement, u: uPlot | null | undefined) => {
      if (textK !== 1) { textK = 1; boxRef.current?.style.removeProperty("--qz-table-k"); }
      if (layer.kind === "table") releaseLegendFit(stageEl, u);
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const box = boxRef.current;
      const stage = box?.parentElement;
      const fr = plotRef?.current?.over?.getBoundingClientRect();
      if (!box || !stage || !fr?.width || !fr.height) return;
      const sr = stage.getBoundingClientRect();
      const frame = { left: fr.left - sr.left, top: fr.top - sr.top, width: fr.width, height: fr.height };
      frameRef.current = frame;
      const ar = areaRef.current?.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      const g = ar?.width ? { l: ar.left - br.left, t: ar.top - br.top, r: br.right - ar.right, b: br.bottom - ar.bottom } : { l: 0, t: 0, r: 0, b: 0 };
      let at = atRef.current;
      // An auto table with no clear spot inside the plot stands BESIDE it: the plot host gave up the room (lib/tableBeside).
      const u = plotRef?.current;
      const stageEl = u?.root?.closest<HTMLElement>(".qzk-stage,.qzk-bg-stage") ?? stage;
      seen.stage = stageEl;
      seen.u = u;
      const lay = u && panelBeside !== false
        ? besideFor(stageEl, u, layersRef.current, windowId || panelBeside !== undefined ? undefined : () => ({ corners: fitLabelCorners(), boxes: fitLabelBoxes() }), panelRow ? u.root?.parentElement?.parentElement : undefined)
        : null;
      const bx = lay?.boxes.get(layer.id);
      if (bx || dragRef.current) unfit(stageEl, u);
      if (bx) {
        // The column is the stage's right edge (8 px in), right of the plot, its right axes and an outside legend (shell.css moves that
        // legend left by the same room).
        const left = sr.width - BESIDE_GAP - bx.width;
        const top = frame.top + bx.top;
        besideRoomRef.current = lay?.room ?? 0;
        besideAtRef.current = [(left - frame.left) / frame.width, (top - frame.top) / frame.height, bx.width / frame.width, bx.height / frame.height];
        if (!dragRef.current) {
          const next = [left, top, bx.width, Math.min(bx.height, Math.max(0, frame.height - bx.top))].map(Math.round);
          if (next.some((v, i) => v !== last[i])) {
            last = next;
            Object.assign(box.style, { left: `${next[0]}px`, top: `${next[1]}px`, width: `${next[2]}px`, height: `${next[3]}px` });
            relegend();
          }
          return;
        }
      } else besideAtRef.current = null;
      if (layer.kind === "table" && layer.auto && !dragRef.current) {
        // An inset graph or image over this plot (the other boxes of the stage, as shares of the frame) is text to the table: it keeps off it.
        const obstacles = [...stage.querySelectorAll<HTMLElement>("[data-testid=graph-layer]:not([data-layer-kind=table])")].flatMap((o) => {
          const r = o.getBoundingClientRect();
          const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
          if (!(r.width > 0) || cx < fr.left || cx > fr.right || cy < fr.top || cy > fr.bottom) return [];
          return [[(r.left - fr.left) / fr.width, (r.top - fr.top) / fr.height, r.width / fr.width, r.height / fr.height] as LayerAt];
        });
        if (u && !windowId && panelBeside === undefined) // ... and so is a fit's label on the focused plot
          for (const [l, t, r, b] of drawnLabels(u, { corners: [], boxes: fitLabelBoxes() })?.drawn ?? []) obstacles.push([l, t, r - l, b - t]);
        const key = `${Math.round(frame.width)}x${Math.round(frame.height)}|${layer.at.join(",")}|${layer.rows.flat().join("|")}|${plotRef?.current?.data?.[0]?.length ?? 0}|${scaleKinds(u)}|${obstacles.map((o) => o.map((v) => Math.round(v * 200)).join(",")).join(";")}`;
        if (fit?.key !== key) fit = { key, at: autoTableAt(layer.at, layer.rows, frame, plottedPoints(plotRef?.current), obstacles) };
        at = fit.at;
        // The table never covers the legend (lib/tableLegendFit): the table gives way first, then an app-placed legend, then the table's text.
        const first = layersRef.current.find((l) => l.kind === "table" && l.auto);
        if (u && first?.id === layer.id && panelBeside !== false) {
          const plan = tableLegendPlan(stageEl, u, frame, at, plottedPoints(u), `${key}|${layer.id}`, layer.id);
          at = plan.at;
        }
        // The text shrinks with a box that is narrower than it needs (a tiny plot, or a share of it the legend left): never cut at the cell.
        const share = Math.min(1, Math.max(TEXT_FLOOR, (at[2] * frame.width) / tableSizePx(layer.rows).w));
        const want = Math.round(share * 100) / 100;
        if (want !== textK) { textK = want; box.style.setProperty("--qz-table-k", String(want)); }
      }
      const r = insetBoxRect(frame, at, g);
      // Whole pixels, and a move under one pixel is no move: the inset's plot
      // area snaps to device pixels, so its measured gutters shift with the box
      // size, and re-placing on every sub-pixel change made the box jitter
      // forever (found live: a double-click never landed on a "stable" box).
      const next = [r.left, r.top, r.width, r.height].map(Math.round);
      if (last.length && next[0] === last[0] && next[1] === last[1] && Math.abs(next[2] - last[2]) <= 1 && Math.abs(next[3] - last[3]) <= 1) return;
      last = next;
      Object.assign(box.style, { left: `${next[0]}px`, top: `${next[1]}px`, width: `${next[2]}px`, height: `${next[3]}px` });
      relegend();
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      if (layer.kind === "table" && panelBeside !== false) releaseLegendFit(seen.stage, seen.u); // the legend gets its size and place back
      queueMicrotask(relegend);
    };
  }, [plotRef, layer, windowId, panelRow, panelBeside]);

  const start = (mode: "move" | "size") => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || inPanel?.locked) return;
    if (mode === "size" && besideAtRef.current) return; // a table beside the plot has no frame to resize in
    dragRoomRef.current = besideAtRef.current ? besideRoomRef.current : 0;
    if (besideAtRef.current) atRef.current = besideAtRef.current; // a drag starts from where it stands
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, at: atRef.current, mode };
    setDragging(true);
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    const frame = frameRef.current;
    if (!d || !frame) return;
    const [l, t, w, h] = d.at;
    // From beside the plot the table may stay outside the frame's right edge until the pointer brings it in.
    atRef.current = d.mode === "move" && l > 1 - w + 1e-6
      ? [Math.min(Math.max(l + (e.clientX - d.x) / frame.width, 0), l), Math.min(Math.max(t + (e.clientY - d.y) / frame.height, 0), Math.max(0, 1 - h)), w, h]
      : (d.mode === "move" ? movedAt : resizedAt)(d.at, frame, e.clientX - d.x, e.clientY - d.y);
  };
  const end = () => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    setDragging(false);
    // Dropped back on or past the frame's edge it is the user's, inside the plot (the plot then takes its width back).
    const frame = frameRef.current;
    let dropped = frame ? movedAt(atRef.current, frame, 0, 0) : atRef.current;
    if (frame && dragRoomRef.current > 0) {
      // The plot is about to take its width back: keep the table's pixel size and place in it, not its share of the narrow frame.
      const k = frame.width / (frame.width + dragRoomRef.current);
      dropped = [dropped[0] * k, dropped[1], dropped[2] * k, dropped[3]];
    }
    if (atRef.current.some((v, i) => v !== d.at[i])) commit(dropped, `${d.mode === "move" ? "move" : "resize"} ${noun}`);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter") return void (e.preventDefault(), openProps());
    if (isDeleteKey(e)) return void (e.preventDefault(), removeLayer(layer.id, windowId));
    if (inPanel?.locked) return;
    const step = e.shiftKey ? NUDGE * 5 : NUDGE;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const [l, t, w, h] = besideAtRef.current ?? layer.at;
    const c = (v: number, hi: number) => Math.min(Math.max(v, 0), hi);
    commit([c(l + d[0], 1 - w), c(t + d[1], 1 - h), w, h], `move ${noun}`);
  };
  const { inkColor: ink, axesBg } = resolvePlotBg(bg);
  const label = layer.kind === "image" ? `Image ${layer.name}` : noun[0].toUpperCase() + noun.slice(1);

  return (
    <div
      ref={boxRef}
      role="group"
      tabIndex={0}
      aria-label={`${label}. Drag to move, Enter for properties, Delete to remove.`}
      title={`${label}: drag to move, double-click for properties`}
      data-testid="graph-layer"
      data-layer-kind={layer.kind}
      data-inset-box={windowId ? "" : undefined}
      className="qz-graph-layer"
      onPointerDown={start("move")}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={openProps}
      onKeyDown={onKey}
      style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, outline: dragging ? "1px dashed var(--accent)" : undefined, touchAction: "none" }}
    >
      {layer.kind === "inset" && <InsetLayerPlot layer={layer} datasets={datasets} areaRef={areaRef} bg={bg} />}
      {layer.kind === "image" && (
        <img src={layer.src} alt={layer.name} draggable={false} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", pointerEvents: "none" }} />
      )}
      {layer.kind === "table" && <TableBody layer={layer} ink={ink} fill={axesBg} />}
      <div
        aria-hidden="true"
        title={`Drag to resize the ${noun}.`}
        onPointerDown={start("size")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        style={{ position: "absolute", right: -5, bottom: -5, width: 10, height: 10 }}
      />
    </div>
  );
}

// The magnifier inset on a Stat plot (item 51): a second canvas drawing the plot's OWN painter over a
// window of its axes (`StatDrawData.view`), pinned over the plot, with the source region outlined on the
// plot and joined to the inset by the flat plot's connector lines (`lib/inset.insetIndicator`).
//
// It reuses the flat inset's saved model (`PlotView.inset`: x, y, at, lines), so it saves with the
// window, moves and resizes like the flat one and exports as shown (`calc/figure_stat_inset.py`). A
// drag on the inset zooms its window (a category plot values and a run of whole categories; a histogram both axes), a
// double-click or the reset button returns to the seeded window. Which plots take it is ONE predicate
// (`lib/statInset.statInsetRefusal`), asked by the stage before it mounts this.

import type { LegendLook } from "../../lib/legendLookRead";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { clampAt, insetIndicator, movedAt, resizedAt, type PxRect } from "../../lib/inset";
import type { InsetView } from "../../lib/plotview";
import { ownWindow, resolveWindow, sourceFractions, zoomedWindow } from "../../lib/statInset";
import type { AxisLabelStyle } from "../../lib/types";
import { type Accent, type Theme, useApp } from "../../store/useApp";
import { insetDraw, statInsetDomain, statInsetMode } from "./statInsetDomain";
import { BOX_PAD, HEADER, HOST_INSET, insetBox, mainFrame } from "./statInsetLayout";
import { plotRect, type StatDrawData } from "./statRender";
import StatStageCanvas from "./StatStageCanvas";
import { observeResize } from "../../lib/ownDocument";
import Icon from "../primitives/Icon";
import { CLOSE } from "../../lib/glyphPaths";
import { EXPAND, RESET } from "../../lib/glyphPathsPanels";

interface Props {
  /** The plot's settled draw (decorated: the same one the canvas and the export read). */
  draw: StatDrawData;
  theme: Theme;
  accent: Accent;
  legendFont?: AxisLabelStyle;
  legendLook?: LegendLook;
}

interface Drag {
  x: number;
  y: number;
  at: InsetView["at"];
  mode: "move" | "size";
}

type Band = [number, number, number, number]; // px in the painter's frame: x0, y0, x1, y1

const ink = { stroke: "var(--text-dim)", strokeWidth: 1, opacity: 0.75 };
const layer = { position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none" } as const;

export default function StatInsetBox({ draw, theme, accent, legendFont, legendLook }: Props) {
  const saved = useApp((s) => s.inset);
  const setInsetMode = useApp((s) => s.setInsetMode);
  const recordHistory = useApp((s) => s.recordHistory);
  const mode = statInsetMode(draw);
  const domain = useMemo(() => statInsetDomain(draw), [draw]);
  const win = useMemo(() => (domain && mode ? resolveWindow(saved, mode, domain) : null), [saved, domain, mode]);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dragAt, setDragAt] = useState<InsetView["at"] | null>(null);
  const [band, setBand] = useState<Band | null>(null);
  const bandStart = useRef<[number, number] | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null); // measures the stage this overlay sits in
  const areaRef = useRef<HTMLDivElement>(null);
  const clipId = useRef(`stat-inset-clip-${Math.random().toString(36).slice(2, 8)}`).current;

  useEffect(() => {
    const stage = anchorRef.current?.parentElement;
    if (!stage) return;
    const read = () => setSize([stage.clientWidth, stage.clientHeight]);
    read();
    const ro = observeResize(stage, read);
    return () => ro();
  }, []);

  const at = dragAt ?? clampAt(saved?.at);
  const lines = saved?.lines ?? true;
  const frame: PxRect = useMemo(() => mainFrame(size[0], size[1], draw), [size, draw]);
  const idraw = useMemo(() => (win ? insetDraw(draw, win, domain?.x) : null), [draw, win, domain]);
  const box = idraw ? insetBox(idraw, frame, at) : null;

  /** Write the shown window and placement over the saved inset (the flat inset's model). */
  const commit = (patch: Partial<InsetView>, label: string) => {
    if (!win || !mode) return;
    const cur = saved;
    // Only this kind's own window carries (`ownWindow`): another kind's x and y never ride along under this tag.
    const next: InsetView = { yZoom: false, ...ownWindow(cur, mode), at: cur?.at ?? at, lines: cur?.lines ?? lines, x: win.x, y: win.y, stat: mode, ...patch };
    if (JSON.stringify(next) === JSON.stringify(cur)) return;
    recordHistory(label);
    useApp.setState({ inset: next });
  };

  if (!win || !domain || !mode || !idraw || !box) return <span ref={anchorRef} hidden />;

  const startDrag = (m: Drag["mode"]) => (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ x: e.clientX, y: e.clientY, at, mode: m });
  };
  const onDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (!drag) return;
    const move = drag.mode === "move" ? movedAt : resizedAt;
    setDragAt(move(drag.at, frame, e.clientX - drag.x, e.clientY - drag.y));
  };
  const endDrag = () => {
    if (!drag) return;
    const done = dragAt ?? drag.at;
    const m = drag.mode;
    setDrag(null);
    setDragAt(null);
    commit({ at: done }, m === "move" ? "move inset" : "resize inset");
  };
  const dragProps = (m: Drag["mode"]) => ({ onPointerDown: startDrag(m), onPointerMove: onDrag, onPointerUp: endDrag, onPointerCancel: endDrag });

  /** A point of the canvas area, in px of the painter's own frame. */
  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = areaRef.current?.getBoundingClientRect();
    return r ? [e.clientX - r.left - HOST_INSET, e.clientY - r.top - HOST_INSET] : [0, 0];
  };
  const zoomStart = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    bandStart.current = local(e);
  };
  const zoomMove = (e: ReactPointerEvent<HTMLElement>) => {
    const s = bandStart.current;
    if (s) setBand([s[0], s[1], ...local(e)]);
  };
  const zoomEnd = (e: ReactPointerEvent<HTMLElement>) => {
    const s = bandStart.current;
    bandStart.current = null;
    setBand(null);
    const r = areaRef.current;
    if (!s || !r) return;
    const [x1, y1] = local(e);
    const pr = plotRect(r.clientWidth - 2 * HOST_INSET, r.clientHeight - 2 * HOST_INSET, idraw);
    const f = (px: number, py: number): [number, number] => [(px - pr.x) / pr.w, 1 - (py - pr.y) / pr.h];
    const [a, b] = [f(s[0], s[1]), f(x1, y1)];
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    const next = zoomedWindow(mode, win, [clamp(a[0]), clamp(a[1]), clamp(b[0]), clamp(b[1])], domain.x);
    if (next) commit({ x: next.x, y: next.y, yZoom: true }, "zoom inset");
  };
  const reset = () => {
    const seed = resolveWindow(null, mode, domain);
    commit({ x: seed.x, y: seed.y, yZoom: false }, "reset inset");
  };

  const [sx0, sy0, sx1, sy1] = sourceFractions(domain, win);
  const src: [number, number, number, number] = [
    frame.left + sx0 * frame.width, frame.top + (1 - sy0) * frame.height, frame.left + sx1 * frame.width, frame.top + (1 - sy1) * frame.height,
  ];
  const ind = insetIndicator(frame, src, at, lines);

  return (
    <>
      <span ref={anchorRef} hidden />
      <svg aria-hidden="true" data-testid="stat-inset-indicator" style={layer}>
        <defs><clipPath id={clipId}><rect x={frame.left} y={frame.top} width={frame.width} height={frame.height} /></clipPath></defs>
        <rect clipPath={`url(#${clipId})`} x={ind.rect.left} y={ind.rect.top} width={Math.max(0, ind.rect.width)} height={Math.max(0, ind.rect.height)} fill="none" {...ink} />
      </svg>
      <div className="qzk-glass" data-testid="stat-inset-box" style={{ left: box.left, top: box.top, width: box.width, height: box.height, padding: BOX_PAD, pointerEvents: "auto" }}>
        <div {...dragProps("move")} title="Drag to move the inset."
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10, color: "var(--text-faint)", height: HEADER - BOX_PAD, marginBottom: 2 }}>
          <span>inset · drag to zoom</span>
          <span style={{ display: "flex", gap: 2 }}>
            <button aria-label="Connector lines" aria-pressed={lines} className="qzk-tool-btn" title="Show lines to the magnified region."
              onClick={() => commit({ lines: !lines }, "toggle inset lines")}><Icon d={EXPAND} /></button>
            <button aria-label="Reset inset window" className="qzk-tool-btn" title="Back to the opening window (also: double-click the inset)." onClick={reset}><Icon d={RESET} /></button>
            <button aria-label="Close inset" className="qzk-tool-btn" title="Close inset" onClick={() => setInsetMode(false)}><Icon d={CLOSE} /></button>
          </span>
        </div>
        <div ref={areaRef} data-testid="stat-inset-area" onPointerDown={zoomStart} onPointerMove={zoomMove} onPointerUp={zoomEnd} onDoubleClick={reset}
          style={{ position: "absolute", left: BOX_PAD, right: BOX_PAD, top: HEADER, bottom: BOX_PAD, cursor: "crosshair", touchAction: "none" }}>
          <StatStageCanvas data={idraw} theme={theme} accent={accent} legendFont={legendFont} legendLook={legendLook} />
          {band && (
            <div aria-hidden="true" style={{ position: "absolute", left: HOST_INSET + Math.min(band[0], band[2]), top: HOST_INSET + Math.min(band[1], band[3]),
              width: Math.abs(band[2] - band[0]), height: Math.abs(band[3] - band[1]), border: "1px dashed var(--accent)", pointerEvents: "none" }} />
          )}
        </div>
        <div {...dragProps("size")} aria-label="Resize inset" title="Drag to resize the inset." style={{ position: "absolute", right: 0, bottom: 0, width: 10, height: 10 }} />
      </div>
      {/* Over the box: a connector ends on the inset's PLOT AREA, across its tick labels, as exported. */}
      <svg aria-hidden="true" data-testid="stat-inset-connectors" style={layer}>
        {ind.segments.map((s, i) => <line key={i} x1={s[0]} y1={s[1]} x2={s[2]} y2={s[3]} {...ink} />)}
      </svg>
    </>
  );
}

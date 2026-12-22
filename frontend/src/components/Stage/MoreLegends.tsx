// The legends after the first (`PlotView.moreLegends`): one glass box each at its own place (a fraction of the plot frame, Origin's
// own), with its own title and look, listing the curves it names. Lazy: `PlotLegend` loads it only when a plot holds a second legend.
// The live plot's boxes can be dragged, double-clicked (their popup) and deleted (Delete, or the box's menu); a background window's are
// read-only (`interactive` false). The rows are read exactly as the first legend's (`legendRowStyle`, the curve's own rename), and a
// hidden curve is left out as the export leaves it out.
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";

import ContextMenu from "../overlays/ContextMenuLazy";
import { inColumns } from "../../lib/legendColumns";
import { legendLookCss } from "../../lib/legendLookCss";
import { clearOffsets, type ClearBox } from "../../lib/legendClear";
import { readMoreLegends, type MoreLegend } from "../../lib/moreLegends";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import type { SeriesCycle } from "../../lib/seriesStyleCycle";
import type { AxisLabelStyle, DefaultTrace, SeriesStyle } from "../../lib/types";
import { FRAME_VARS, frameAnchorStyle } from "../../lib/uplotFrameVars";
import { withUnit } from "../../lib/uplotOpts";
import { openFigureDialog } from "../../store/figureDialogs";
import { patchMoreLegend, removeMoreLegend } from "../../store/moreLegends";
import { useApp } from "../../store/useApp";
import { RichText } from "../primitives";
import LegendSample from "./LegendSample";
import { legendRowStyle } from "./legendRowStyle";
import { observeResize, ownerDoc } from "../../lib/ownDocument";

export interface MoreLegendsProps {
  legends: unknown;
  series: PlotSeriesSpec[];
  styleList?: (SeriesStyle | undefined)[];
  labels?: (string | undefined)[];
  seriesCycle?: SeriesCycle;
  plotted: number[];
  hidden?: boolean[];
  isDarkBg?: boolean;
  inkColor?: string;
  defaultTrace?: DefaultTrace;
  /** The first legend's font: size, bold and italic are shared by every box. */
  font?: AxisLabelStyle;
  seriesLabels: Record<number, string>;
  interactive: boolean;
}

/** The plot frame in client px (the stage's own box plus the frame vars the plot publishes), or null before the plot has laid out. */
function frameRectOf(stage: HTMLElement | null): ClearBox | null {
  if (!stage) return null;
  const vars = getComputedStyle(stage);
  const px = (name: string): number => parseFloat(vars.getPropertyValue(name));
  const [left, top, w, h] = [px(FRAME_VARS.left), px(FRAME_VARS.top), px(FRAME_VARS.width), px(FRAME_VARS.height)];
  if (![left, top, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const r = stage.getBoundingClientRect();
  return { x: r.left + left, y: r.top + top, w, h };
}

/** Fractions of the plot frame at a pointer position, for a box grabbed `grip` px from its top-left. */
function frameFraction(box: HTMLElement, x: number, y: number, grip: [number, number]): [number, number] | null {
  const f = frameRectOf(box.parentElement);
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
  return f ? [clamp((x - grip[0] - f.x) / f.w), clamp((y - grip[1] - f.y) / f.h)] : null;
}

const CLEAR_GAP_PX = 6;

/** Where each legend after the first is DRAWN: clear of the legends before it (`lib/legendClear.ts`; the export measures the same way). Measured
 *  after layout, and again when the stage or any legend changes size; a box being dragged is left alone until it is dropped. The stored
 *  place never changes: only a transform on the box. */
function useClearOfEarlier(els: Map<string, HTMLElement>, ids: readonly string[], watch: string): () => void {
  const run = useRef<() => void>(() => undefined);
  run.current = () => {
    const boxes = ids.map((id) => els.get(id)).filter((e): e is HTMLElement => !!e);
    const stage = boxes[0]?.parentElement ?? null;
    const frame = frameRectOf(stage);
    if (!stage || !frame || boxes.some((b) => b.dataset.dragging)) return;
    for (const b of boxes) b.style.transform = ""; // measure where they would stand
    const firsts = [...stage.querySelectorAll<HTMLElement>(":scope > .qzk-legend:not(.qzk-more-legend)")];
    const rect = (e: HTMLElement): ClearBox => {
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    const all = [...firsts, ...boxes];
    const offsets = clearOffsets(all.map(rect), frame, CLEAR_GAP_PX);
    all.forEach((e, k) => {
      if (k < firsts.length) return;
      const [dx, dy] = offsets[k]!;
      e.style.transform = dx || dy ? `translate(${Math.round(dx)}px, ${Math.round(dy)}px)` : "";
    });
  };
  useLayoutEffect(() => {
    const stage = [...els.values()][0]?.parentElement;
    if (!stage) return;
    const go = () => run.current();
    go();
    // The legends stand at fractions of the plot frame, which the plot publishes as custom properties on the stage after it lays out (a resize
    // moves the frame without changing any legend's size), so a change of the stage's style measures again too.
    const frameMoved = new MutationObserver(go);
    frameMoved.observe(stage, { attributes: true, attributeFilter: ["style"] });
    if (typeof ResizeObserver === "undefined") return () => frameMoved.disconnect(); // (no layout engine to watch)
    // the stage, the first legend and every box: text or rows changing change their size
    const watcher = observeResize([stage, ...stage.querySelectorAll(":scope > .qzk-legend")], go);
    return () => {
      watcher();
      frameMoved.disconnect();
    };
  }, [els, watch]);
  return () => run.current();
}

function LegendBox({ m, p, reg, relayout }: { m: MoreLegend; p: MoreLegendsProps; reg: (id: string, el: HTMLElement | null) => void; relayout: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const tool = useApp((s) => s.plotTool);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const defaultLabel = (s: PlotSeriesSpec) => s.legend ?? withUnit(s.label, s.unit);
  const rows = m.rows.flatMap((channel) => {
    const i = p.plotted.indexOf(channel);
    const s = p.series[i];
    if (i < 0 || !s || p.hidden?.[i]) return [];
    const text = p.labels?.[i] ?? p.seriesLabels[channel] ?? defaultLabel(s);
    if (text === "") return [];
    const { swatch, sample } = legendRowStyle(s, i, p.styleList, p.seriesCycle, p.isDarkBg ?? true, p.inkColor);
    return [(
      <div className="it" key={channel}>
        <LegendSample color={swatch} style={sample} defaultTrace={p.defaultTrace} filled={s.selected} lenEm={m.look?.swatch} />
        <span className="qzk-legend-label" title={text}><RichText text={text} /></span>
      </div>
    )];
  });
  if (rows.length === 0 && !m.title) return null;
  const drag = (e: MouseEvent<HTMLDivElement>) => {
    const box = ref.current;
    if (!p.interactive || tool !== "pointer" || e.button !== 0 || !box || (e.target as HTMLElement).closest("input, button")) return;
    e.preventDefault();
    box.focus(); // the box takes the keyboard: Delete removes it
    box.dataset.dragging = "1"; // a drag in progress is not corrected: the box follows the pointer where it is drawn
    box.style.transform = "";
    const r = box.getBoundingClientRect();
    const grip: [number, number] = [e.clientX - r.left, e.clientY - r.top];
    const [sx, sy] = [e.clientX, e.clientY];
    let stepped = false;
    const doc = ownerDoc(box);
    const move = (ev: globalThis.MouseEvent) => {
      if (!stepped && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return; // a click with a little jitter is no drag
      const at = frameFraction(box, ev.clientX, ev.clientY, grip);
      if (!at) return;
      patchMoreLegend(m.id, { at }, stepped ? false : "move legend"); // one step per drag
      stepped = true;
    };
    const up = () => {
      delete box.dataset.dragging;
      relayout(); // only its result is corrected
      doc.removeEventListener("mousemove", move);
      doc.removeEventListener("mouseup", up);
    };
    doc.addEventListener("mousemove", move);
    doc.addEventListener("mouseup", up);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!p.interactive || (e.key !== "Delete" && e.key !== "Backspace")) return;
    e.preventDefault();
    removeMoreLegend(m.id);
  };
  return (
    <div
      ref={(el) => { ref.current = el; reg(m.id, el); }}
      className={`qzk-glass qzk-legend qzk-more-legend${p.font?.bold ? " fb" : ""}${p.font?.italic ? " fi" : ""}`}
      style={{ ...frameAnchorStyle(m.at), ...legendLookCss(m.look), "--lg-fs": p.font?.size && `${p.font.size}px` } as CSSProperties}
      role="group"
      aria-label={m.title ? `Legend ${m.title}` : "Plot legend"}
      tabIndex={p.interactive ? 0 : undefined}
      data-legend-id={m.id}
      title={p.interactive && tool === "pointer" ? "Drag to move · double-click for legend formatting · Delete removes this legend" : undefined}
      onMouseDown={drag}
      onKeyDown={onKey}
      onDoubleClick={p.interactive ? () => openFigureDialog({ kind: "legend", id: m.id }) : undefined}
      onContextMenu={p.interactive ? (e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY }); } : undefined}
    >
      <div className="qzk-legend-content">
        {m.title ? <div className="it qzk-legend-title"><RichText text={m.title} /></div> : null}
        {inColumns(m.look, rows)}
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          help={{ label: "plot legend", query: "plot" }}
          onClose={() => setMenu(null)}
          items={[
            { label: "Legend formatting…", run: () => openFigureDialog({ kind: "legend", id: m.id }) },
            { label: "Delete legend", run: () => removeMoreLegend(m.id) },
          ]}
        />
      )}
    </div>
  );
}

export default function MoreLegends(p: MoreLegendsProps) {
  const els = useRef(new Map<string, HTMLElement>()).current;
  const list = readMoreLegends(p.legends);
  const ids = list.map((m) => m.id);
  // anything that changes what a box shows (its rows, texts, look, place, the first legend's font) re-measures
  const watch = JSON.stringify([list, p.font, p.seriesLabels, p.plotted, p.hidden, p.labels]);
  const relayout = useClearOfEarlier(els, ids, watch);
  const reg = (id: string, el: HTMLElement | null) => (el ? els.set(id, el) : els.delete(id));
  return <>{list.map((m) => <LegendBox key={m.id} m={m} p={p} reg={reg} relayout={relayout} />)}</>;
}

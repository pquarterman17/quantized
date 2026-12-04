// The legends after the first (`PlotView.moreLegends`): one glass box each at its own place (a fraction of the plot frame, Origin's
// own), with its own title and look, listing the curves it names. Lazy: `PlotLegend` loads it only when a plot holds a second legend.
// The live plot's boxes can be dragged, double-clicked (their popup) and deleted (Delete, or the box's menu); a background window's are
// read-only (`interactive` false). The rows are read exactly as the first legend's (`legendRowStyle`, the curve's own rename), and a
// hidden curve is left out as the export leaves it out.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";

import ContextMenu from "../overlays/ContextMenuLazy";
import { inColumns } from "../../lib/legendColumns";
import { legendLookCss } from "../../lib/legendLookCss";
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

/** Fractions of the plot frame at a pointer position, for a box grabbed `grip` px from its top-left. */
function frameFraction(box: HTMLElement, x: number, y: number, grip: [number, number]): [number, number] | null {
  const stage = box.offsetParent as HTMLElement | null;
  if (!stage) return null;
  const vars = getComputedStyle(stage);
  const px = (name: string): number => parseFloat(vars.getPropertyValue(name));
  const [left, top, w, h] = [px(FRAME_VARS.left), px(FRAME_VARS.top), px(FRAME_VARS.width), px(FRAME_VARS.height)];
  if (![left, top, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const r = stage.getBoundingClientRect();
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1);
  return [clamp((x - grip[0] - r.left - left) / w), clamp((y - grip[1] - r.top - top) / h)];
}

function LegendBox({ m, p }: { m: MoreLegend; p: MoreLegendsProps }) {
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
    const r = box.getBoundingClientRect();
    const grip: [number, number] = [e.clientX - r.left, e.clientY - r.top];
    const [sx, sy] = [e.clientX, e.clientY];
    let stepped = false;
    const move = (ev: globalThis.MouseEvent) => {
      if (!stepped && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return; // a click with a little jitter is no drag
      const at = frameFraction(box, ev.clientX, ev.clientY, grip);
      if (!at) return;
      patchMoreLegend(m.id, { at }, stepped ? false : "move legend"); // one step per drag
      stepped = true;
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!p.interactive || (e.key !== "Delete" && e.key !== "Backspace")) return;
    e.preventDefault();
    removeMoreLegend(m.id);
  };
  return (
    <div
      ref={ref}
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
  return <>{readMoreLegends(p.legends).map((m) => <LegendBox key={m.id} m={m} p={p} />)}</>;
}

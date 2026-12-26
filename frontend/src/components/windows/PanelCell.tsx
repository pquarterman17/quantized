// One dataset's viewport inside a multi-panel composite window (MAIN_PLAN
// #19 v1, row/column/grid layouts): the SAME usePlotPayload -> PlotViewport
// pipeline every single-dataset window uses (see BackgroundPlotWindow's
// BackgroundXYWindow), so row exclusion/filter (#50/#53) and every per-
// channel style/label/error mapping already apply with no extra plumbing.
// Always the plain default-channels XY view — a panel cell has no per-panel
// config UI in v1 (log axes, overlays, custom channel picks, …), matching
// the quick pick's "sensible default" framing. `syncKey` (when given) joins
// this viewport to the composite window's PRIVATE cross-panel sync group
// (`lib/panelwindow.panelSyncKey`) so x-zoom/cursor link across sibling
// panels — the row/column/grid layouts pass it; a lone/overlay viewport
// doesn't need one.
//
// P3.3 auto dash/marker cycle: a cell passes NO `seriesCycle`, deliberately. A
// composite `kind:"panel"` window has no publication export at all — it is not a
// Figure Page panel source (`figurepage/panelResolve.panelFigure`'s "window"
// branch requires `win.kind === "plot"`), and the Stage export commands all
// render the FOCUSED window (`figureSpecStage.buildStageFigureSpec`), which a panel
// window can never be: `store/windows.ts`'s `focusWindow` leaves
// `focusedWindowId` alone for any `kind !== "plot"` target and merely raises its
// z. So there is nothing for a cycled dash to match, and the rule this feature
// is built on is that a canvas cycles only when its own export renders the same
// dash at the same position. (It is also moot in practice: `CELL_VIEW` is
// `defaultPlotView()`, so a cell has no per-series styles to resolve either.)
// Recorded in the P3.3 table in plans/PRIMARY_SOFTWARE_AUDIT_PLAN.md.
//
// Drag-to-rearrange follow-up: the dataset name used to ride uPlot's own
// `.u-title` (INSIDE the canvas host, re-rendered by uPlot itself) — that
// can't be a drag handle without fighting uPlot's own mouse handling, so it's
// promoted to a real header row owned by THIS component (`title=""` below
// turns uPlot's built-in title off; PlotViewport reserves zero height for an
// empty title). The header is window furniture (like an MDI title bar), so
// dragging it rearranges cells in ANY plot tool — the canvas underneath
// keeps its normal box-zoom/pan/etc regardless of tool mode. Reorder is a
// reorder-INSERT (drop A on B splices A into B's slot), computed by the pure
// `lib/panelwindow.reorderPanelDatasetIds` and applied via the store's
// `reorderPanelDatasets` — this component only decides WHEN a drop landed
// and on which two indices.

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type uPlot from "uplot";

import {
  decodePanelCellDrag,
  encodePanelCellDrag,
  PANEL_CELL_DND,
} from "../../lib/panelwindow";
import { cellFitStepped, cellNarrow, cellTitleEm, withCellFit } from "../../lib/cellBandFit";
import { cellPlotView } from "../../lib/panelCells";
import { cellTitleText } from "../../lib/panelChannelCells";
import { cellBaseView } from "../../lib/panelCellView";
import { defaultPlotView } from "../../lib/plotview";
import type { SpatialPanel } from "../../lib/multipanel";
import { frameRect } from "../../lib/uplotFrameVars";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { openFigureDialog } from "../../store/figureDialogs";
import { canvasLineWidth, resolveTemplate } from "../../lib/plotTemplates";
import type { Dataset } from "../../lib/types";
import { LINEAR_PATHS, POINTS_PATHS, STEPPED_MID_PATHS, STEPPED_PATHS, STEPPED_PATHS_PRE } from "../../lib/uplotPaths";
import { useApp } from "../../store/useApp";
import PlotViewport from "../Stage/PlotViewport";
import SpatialPanelLegend from "../Stage/SpatialPanelLegend";
import { spatialLegendPx } from "../Stage/spatialLegendSize";
import PanelLegendSelect from "./PanelLegendSelect";
import type { PanelLegendMode } from "../../store/panelWindowLegend";
import { usePlotPayload } from "../Stage/usePlotPayload";
import { observeResize } from "../../lib/ownDocument";
import Icon from "../primitives/Icon";
import { MINUS } from "../../lib/glyphPaths";
import { DOWNLOAD } from "../../lib/glyphPathsPanels";

export interface PanelCellProps {
  dataset: Dataset;
  /** The one Y channel this cell draws (a sheet split one panel per channel); null: the sheet's default curves. */
  channel?: number | null;
  syncKey?: string;
  /** The composite window this cell lives in (drag payload + store target). */
  windowId: string;
  /** This cell's position in `win.panel.datasetIds` — see PanelPlotWindow's
   *  header comment on why it's the RAW array index, not a render-order one. */
  index: number;
  /** This cell as a panel with its own settings over it, and the key its popups carry (lib/panelCells.ts). */
  cell?: { panel: SpatialPanel; key: string; edited: boolean };
  /** The window's one Export button (the first cell's header): the cells as one page, as shown (lib/panelWindowExport.ts). */
  exportPage?: boolean;
  /** This cell draws the legend (the window's "Legend" setting), and the window's setting itself for the control in the first cell's header. */
  legend?: boolean;
  legendMode?: PanelLegendMode;
}

/** The cell's body element carries its live plot (for the export, which reads the range the screen draws). */
export type CellBody = HTMLDivElement & { qzPlotRef?: { current: uPlot | null } };
const CELL_VIEW = defaultPlotView();
// One empty list for the overlay props: they are PlotViewport rebuild deps,
// so a fresh `[]` per render rebuilt every cell's plot on each re-render
// (a drag highlight, a store write).
const NONE: never[] = [];
const NARROW_HINT = "Narrow: widen the window or tick One panel per channel";

function isPanelCellDrag(dt: DataTransfer | null): boolean {
  return !!dt && Array.from(dt.types).includes(PANEL_CELL_DND);
}

export default function PanelCell({ dataset, channel = null, syncKey, windowId, index, cell, exportPage, legend, legendMode }: PanelCellProps) {
  // what the cell overrides over the default view; an untouched cell reads exactly the default view
  // the sheet's own default view (error bindings, held-back columns, Y1/Y2 split), the cell's one channel when split
  const base = useMemo(() => cellBaseView(dataset, channel), [dataset, channel]);
  const view = useMemo(() => (cell?.edited ? cellPlotView(cell.panel, base) : base), [cell?.edited, cell?.panel, base]);
  const fontSize = resolveTemplate(view.plotTemplate).fontSize;
  const fit = useMemo(() => ({
    opts: (w: number, h: number, o: uPlot.Options) => withCellFit(true, w, h, fontSize, o),
    stepped: (w: number, h: number, w0: number, h0: number) => cellFitStepped(true, w, h, w0, h0, fontSize, { x: view.xAxisLabel.length || 8, y: view.yAxisLabel.length || 8, xEm: cellTitleEm(view.xAxisLabel), yEm: cellTitleEm(view.yAxisLabel) }, !!view.y2Keys?.length),
  }), [fontSize, view.xAxisLabel, view.yAxisLabel, view.y2Keys]);
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const defaultTrace = useApp((s) => s.defaultTrace);
  const defaultLineWidth = useApp((s) => s.defaultLineWidth);
  const excludedDisplay = useApp((s) => s.excludedDisplay);
  const reorderPanelDatasets = useApp((s) => s.reorderPanelDatasets);
  const removePanelCell = useApp((s) => s.removePanelCell);
  const cellTitle = cellTitleText(dataset, channel);
  const plotRef = useRef<uPlot | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 999, h: 999 }); // the body's size: the legend is sized with it, as a page panel's is
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = observeResize(el, () => setBox({ w: el.clientWidth, h: el.clientHeight }));
    return () => ro();
  }, []);
  // where the plot area stands in the body, for the legend to sit inside it (the CSS vars `.qzk-legend.ne` reads, as on a page panel)
  const [frame, setFrame] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  // Local drag affordance state (same idiom as ZoneWell's `over` / DatasetRow's
  // `dropEdge`): `dragging` dims THIS cell while ITS header is the drag
  // source; `dragOver` highlights THIS cell while another cell's drag hovers
  // it as the drop target. Neither needs to be lifted to the parent — HTML5
  // DnD delivers dragstart/dragover/drop straight to the element under the
  // pointer.
  const [dragging, setDragging] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const { displayPayload, plotted, styleList, labelList, errorBars, colorByColumns, hidden } = usePlotPayload({
    active: dataset,
    yScale: view.yScale,
    xScale: view.xScale,
    xKey: view.xKey,
    yKeys: view.yKeys,
    groupKey: CELL_VIEW.groupKey,
    y2Keys: view.y2Keys,
    seriesOrder: CELL_VIEW.seriesOrder,
    seriesStyles: view.seriesStyles,
    seriesLabels: view.seriesLabels,
    errKeys: view.errKeys,
    hiddenChannels: view.hiddenChannels,
    waterfall: CELL_VIEW.waterfall,
    excludedDisplay,
    fitOverlay: null,
    baselineOverlay: null,
    peakOverlay: null,
    derivOverlay: null,
    selection: null,
    defaultTrace,
  });

  useEffect(() => {
    if (!legend) return;
    const id = window.setTimeout(() => { // after the plot has taken its size
      const u = plotRef.current;
      const body = bodyRef.current;
      setFrame(u && body ? frameRect(u.over.getBoundingClientRect(), body.getBoundingClientRect()) : null); // CSS px, as the page's legends read the frame
    }, 120);
    return () => window.clearTimeout(id);
  }, [legend, box.w, box.h, view, displayPayload]);

  // a double-click on an axis band or a curve opens that cell's own popup (the same ones an imported page's panel opens)
  const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    const u = plotRef.current;
    if (!cell || !u) return;
    const over = u.over.getBoundingClientRect();
    const root = u.root.getBoundingClientRect();
    const { clientX, clientY } = e;
    void runLazy("Opening the cell…", () => import("../Stage/spatialPanelHit"))
      .then((m) => m.spatialPanelHit(u, cell.panel, over, root, clientX, clientY))
      .then((hit) => {
        if (!hit) return;
        openFigureDialog("axis" in hit ? { kind: "axis", axis: hit.axis, scope: { panel: cell.key } } : { kind: "plotDetails", channel: hit.channel, scope: { panel: cell.key } });
      }, onLoadFailure);
  };

  return (
    <div
      className={`qzk-panel-cell${dragging ? " dragging" : ""}${dragOver ? " drop-target" : ""}`}
    >
      <div
        className={`qzk-panel-cell-hd${exportPage ? " has-tools" : ""}`}
        title="Drag to reorder panels"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(PANEL_CELL_DND, encodePanelCellDrag({ windowId, fromIndex: index }));
          e.dataTransfer.effectAllowed = "move";
          setDragging(true);
        }}
        onDragEnd={() => setDragging(false)}
        onDragOver={(e) => {
          if (!isPanelCellDrag(e.dataTransfer)) return;
          e.preventDefault(); // required every dragover to keep the drop legal
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (!isPanelCellDrag(e.dataTransfer)) return;
          e.preventDefault();
          setDragOver(false);
          const payload = decodePanelCellDrag(e.dataTransfer.getData(PANEL_CELL_DND));
          if (!payload || payload.windowId !== windowId || payload.fromIndex === index) return; // foreign window / self-drop no-op
          reorderPanelDatasets(windowId, payload.fromIndex, index);
        }}
      >
        <span className="qzk-panel-cell-title" title={cellTitle}>
          {cellTitle}
        </span>
        {cellNarrow(box.w, !!view.y2Keys?.length) && <span className="qzk-panel-cell-hint" title={NARROW_HINT}>{NARROW_HINT}</span>}
        {exportPage && <PanelLegendSelect windowId={windowId} value={legendMode ?? "none"} />}
        {exportPage && (
          <button
            type="button"
            className="qzk-panel-cell-export"
            title="Export page… (all the cells of this window as one page, as shown)"
            aria-label="Export panel window as a page"
            onClick={(e) => {
              e.stopPropagation();
              void runLazy("Preparing the export…", () => import("./panelWindowExport")).then((m) => m.runExportPanelWindowCommand(useApp.getState, windowId), onLoadFailure);
            }}
          >
            <Icon d={DOWNLOAD} />
          </button>
        )}
        <button
          type="button"
          className="qzk-panel-cell-remove"
          title="Remove from panel"
          aria-label={`Remove ${cellTitle} from panel`}
          onClick={(e) => {
            e.stopPropagation();
            removePanelCell(windowId, index);
          }}
        >
          <Icon d={MINUS} />
        </button>
      </div>
      <div className="qzk-panel-cell-body" data-cell-key={cell?.key} ref={(el) => { bodyRef.current = el; if (el) (el as CellBody).qzPlotRef = plotRef; }} onDoubleClick={cell ? onDoubleClick : undefined}>
        <PlotViewport
          plotRef={plotRef}
          fitOpts={fit.opts}
          fitStepped={fit.stepped}
          displayPayload={displayPayload}
          theme={theme}
          accent={accent}
          yScale={view.yScale}
          xScale={view.xScale}
          xLim={view.xLim}
          yLim={view.yLim}
          xStep={view.xStep}
          yStep={view.yStep}
          y2Lim={null}
          y2Scale={null}
          y2Step={null}
          xFmt={view.xFmt}
          yFmt={view.yFmt}
          showGrid={view.showGrid}
          axisBox={CELL_VIEW.showAxisBox}
          plotFrame={view.plotFrame}
          fontSize={resolveTemplate(CELL_VIEW.plotTemplate).fontSize}
          baseLineWidth={canvasLineWidth(CELL_VIEW.plotTemplate, defaultLineWidth)}
          defaultTrace={defaultTrace}
          steppedPaths={STEPPED_PATHS}
          steppedPathsPre={STEPPED_PATHS_PRE}
          steppedPathsMid={STEPPED_MID_PATHS}
          linearPaths={LINEAR_PATHS}
          pointsPaths={POINTS_PATHS}
          wheelZoom={false}
          title=""
          xAxisLabel={view.xAxisLabel}
          yAxisLabel={view.yAxisLabel}
          y2AxisLabel={CELL_VIEW.y2AxisLabel}
          refLines={NONE}
          annotations={NONE}
          regionShades={NONE}
          seriesStyles={styleList}
          plotted={plotted}
          seriesLabels={labelList}
          errorBars={errorBars}
          colorByColumns={colorByColumns}
          hidden={hidden}
          tool="zoom"
          onReadout={() => {}}
          peakWizardEdit={null}
          anchorEdit={null}
          syncKey={syncKey}
        />
        {legend && displayPayload && box.w >= 90 && (!frame || frame.width >= 64) && (() => { // a cell whose plot area is narrower than its legend draws none (the window's setting stays)
          const entries = displayPayload.series.flatMap((sr, i) => (hidden?.[i] ? [] : [{ label: labelList?.[i] ?? sr.label, style: styleList?.[i], displayIndex: i }]));
          return entries.length ? (
            <div className="qzk-spatial-legend-layer" style={{ ...(frame ? { ["--qz-frame-top" as string]: `${frame.top}px`, ["--qz-frame-left" as string]: `${frame.left}px`, ["--qz-frame-width" as string]: `${frame.width}px` } : {}), ["--lg-fs" as string]: `${spatialLegendPx({ fontSize: resolveTemplate(view.plotTemplate).fontSize, width: box.w || 300, height: box.h || 300, rows: entries.length })}px` }}>
              <SpatialPanelLegend entries={entries} isDarkBg={theme === "dark"} />
            </div>
          ) : null;
        })()}
      </div>
    </div>
  );
}

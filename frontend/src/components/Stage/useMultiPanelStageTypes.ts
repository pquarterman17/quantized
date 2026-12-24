// The multi-panel stage hook's params and result types, split out of
// `useMultiPanelStage.ts` (its module-size pin) so the hook module holds the
// hook. Re-exported from there, so no importer changed.

import type { CSSProperties, RefObject } from "react";

import type { HalfLim } from "../../lib/axisLim";
import type { Composition } from "../../lib/composition";
import type { PanelFit, PixelRect } from "../../lib/panelLayout";
import type { PageSetup } from "../../lib/pagesetup";
import type { PlotBg } from "../../lib/plotview";
import type { BuildOptsArgs } from "../../lib/uplotOpts";
import type { AxisFormat, AxisLabelStyle, AxisScale, Dataset, DefaultTrace, RefLine, SeriesStyle } from "../../lib/types";
import type { Readout } from "../../lib/uplotTools";
import type { Accent, ExcludedDisplay, PlotTool, Theme } from "../../store/useApp";
import type { PanelBoxHandler } from "./panelBoxSelect";
import type { FacetEncodingRender } from "./useFacetEncoding";
import type { SpatialLegendEntry } from "./SpatialPanelLegend";
import type { SpatialPanel } from "../../lib/multipanel";
import type { PlotPayload } from "../../lib/plotdata";
import type { SpatialFetch } from "./spatialPanelFetch";

export interface SpatialLegendPortal {
  key: string;
  target: HTMLDivElement;
  entries: SpatialLegendEntry[];
  title?: string;
  frameXY?: [number, number];
  columns?: number;
}

/** A statistics panel's mount point: its cell, into which `StatPanelCell` is portaled (`SpatialPanel.stat`). */
export interface SpatialStatPortal {
  key: string;
  target: HTMLDivElement;
  panel: SpatialPanel;
  /** The band plan's scale this cell is drawn at (1 = the default margins). */
  bandScale: number;
  /** Whether the plan dropped its X / Y numbers and title (no room for them in the gap). */
  drop: { x: boolean; y: boolean };
}

/** The page text layer's mount point and each panel's plot area in host pixels (`placeFramedPanels`). */
export interface PageTextTarget {
  target: HTMLDivElement;
  frames: PixelRect[];
  /** The page's band scale, which the page labels' text takes (`lib/panelTextScale.ts`). */
  scale: number;
}

export interface MultiPanelStageState {
  hostRef: RefObject<HTMLDivElement | null>;
  hostStyle: CSSProperties;
  readout: Readout | null;
  tool: string;
  spatialLegends: SpatialLegendPortal[];
  /** The statistics panels' cells (portal a `StatPanelCell` into each). */
  statCells: SpatialStatPortal[];
  pageText: PageTextTarget | null;
  /** The panels' uPlot instances, in panel order (rebuilt with the panels; read it fresh). */
  plots: RefObject<uPlot[]>;
  /** What the stack and the page grid draw from (the fixed-range notice reads them; null / empty while loading). */
  stackPayload: { payload: PlotPayload; channels: number[] } | null;
  spatialPayloads: readonly (SpatialFetch | null)[];
}

export interface MultiPanelStageParams {
  /** The dataset under the plain per-channel stack (the focused view passes
   *  the ACTIVE dataset; a background window passes its own bound dataset). */
  active: Dataset | null;
  /** Spatial-panel dataset lookup only — a background window (which never
   *  renders spatial arrangements) passes a stable empty list. */
  datasets: Dataset[];
  /** The transient panel arrangement (decode-plan #36 / gap #21) — focused-only
   *  singleton state; background windows pass null. */
  composition: Composition | null;
  /** How the spatial composition fills the host (#54). Optional so background
   *  windows (which never render spatial mode) can omit it; defaults to the
   *  PR #47 letterbox ("frames"). */
  panelFit?: PanelFit;
  /** The window's page model (#54 Stage 2) — the letterbox aspect for the
   *  "page" fit. Omitted/null on background windows and non-page fits. */
  pageSetup?: PageSetup | null;
  yScale: AxisScale;
  xScale: AxisScale;
  xLim: HalfLim | null; // a null side = auto for that side (lib/axisLim.ts)
  yLim: HalfLim | null;
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  showGrid: boolean;
  /** The view's Show legend: a hidden legend is given no room above a panel. */
  showLegend?: boolean;
  showAxisBox: boolean; xReversed?: boolean; // x high-to-low: the stack and facet panels, as the flat plot (dir -1)
  /** The plot title's font (`PlotView.titleFont`), applied to the facet panels' titles (the facet level labels, the one title
   *  this grid draws on screen); the export applies the same field to those titles and to the figure title. */
  titleFont?: AxisLabelStyle;
  /** The look of the axis titles (`PlotView.axisLabelStyles`) on the stack's and the grid's panels; null = none has one (`lib/staticTitleEdit.ts`). */
  titleEdit?: BuildOptsArgs["axisLabelEdit"];
  /** Same presentation inputs PlotViewport receives. Multi-panel modes must
   * not silently fall back to uPlot's 12px/1.5px/Line defaults. */
  fontSize?: number;
  baseLineWidth?: number;
  defaultTrace?: DefaultTrace;
  refLines: RefLine[];
  seriesStyles: Record<number, SeriesStyle>;
  breakSeriesStyles?: Record<number, SeriesStyle>; // x-break leg only: `seriesStyles` with the P3.3 cycle resolved (`useBreakSeriesStyles`)
  /** Per-channel legend renames, keyed by dataset channel index (BUG-014).
   *  Honoured by the plain stack, the paneled x-break and the facet grid
   *  alike (round 4): `buildOpts` sets `legend: { show: false }` and
   *  `PlotStage.tsx` mounts this hook's view INSTEAD of `PlotViewport` +
   *  `PlotLegend`, so a panel's y-axis label (`uplotOpts`' `soloLabel`, fed
   *  by the same resolved `labels` array) is the one slot a series' name
   *  appears in — while the EXPORT of every one of those views carries the
   *  rename (`lib/figureSpec.ts`'s `series_styles[i].legend` for the stack
   *  and break views, which export as the flat figure;
   *  `lib/figureSpecFacets.ts` for the grid). SPATIAL is the exception: each
   *  decoded panel carries its own labels from the source figure
   *  (`multipanel.spatialCellStyling`). A background window renders the
   *  stack mode and, with a durable `facetKey` or saved `plot.axisBreaks.x`
   *  (`BackgroundPlotWindow`'s `durableComposition`), the facet grid or the
   *  x-break arrangement too — it passes its own `view.seriesLabels`. */
  seriesLabels?: Record<number, string>;
  /** P3.3 dash/marker cycle — SPATIAL mode only; see `spatialCellStyling`. */
  autoSeriesStyles?: boolean | number;
  /** F4.2c (a) excluded rows — SPATIAL only (`spatialPanelFetch`); callers grey facets (`useGreyedFacets`). */
  excludedDisplay?: ExcludedDisplay;
  xKey: number | null;
  yKeys: number[] | null;
  y2Keys: number[] | null;
  // Item A (PNR.opj Book14 Graph11 repro): the same "Y-error"-designated
  // column bug also hits the plain per-channel stack mode (any Origin book
  // manually stacked, not just an applied multi-layer figure) — these are
  // the SAME fields PlotStage/usePlotPayload already read for the
  // single-plot view, just threaded into this mode's own fetch/render below.
  errKeys: Record<number, number>;
  hiddenChannels: number[];
  seriesOrder: number[] | null;
  /** P1.4 residual 3: the facet grid's encoding (`useFacetEncoding`), or null. */
  encodedFacets?: FacetEncodingRender | null;
  /** A Select rows box drawn inside one panel (`usePanelBoxSelect`); stable, so it never rebuilds the panels. */
  onPanelBox?: PanelBoxHandler;
  /** The focused view passes the live plot tool; a background window passes
   *  the inert "zoom" default (Key Decision 2 — non-interactive). */
  tool: PlotTool;
  theme: Theme;
  accent: Accent;
  /** This instance's uPlot cursor-sync group (`MULTIPANEL_SYNC_KEY` for the
   *  focused stage; a per-window key for a background stack window). */
  syncKey: string;
  /** Item-18 per-window background override, threaded into every panel's
   *  `buildOpts` so axis/grid/ink resolve against the window's actual page
   *  colour. The focused view passes undefined (≡ "theme" — byte-identical
   *  to the pre-item-15 calls, which never passed `bg`). */
  bg?: PlotBg;
  /** ORIGIN_FILE_DECODE_PLAN #38 lazy-book fetch trigger. A STORE ACTION
   *  (stable reference), called imperatively inside the fetch effects —
   *  deliberately NOT a dependency anywhere, mirroring the pre-item-15
   *  `useApp.getState().ensureBookData` idiom so every dependency list stays
   *  field-for-field identical. */
  ensureBookData: (id: string) => void;
}

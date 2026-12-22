// The facet-grid leg of `useMultiPanelStage`'s one DOM-manipulating render
// effect, extracted as a sibling (BUG-014 review round): the hook sits at its
// module-size pin, and the leg needed a new per-panel argument
// (`seriesLabels`). Same split the spatial/stack legs would take if they grew
// — the hook keeps mode selection, state and the effect's lifecycle; this
// file owns "given a host div, N facet panels and one set of cell options,
// build the uPlot instances".
//
// Why `seriesLabels` matters here (BUG-014): a legend rename is per CHANNEL,
// and until this round the facet grid passed NO renames to `buildOpts` at
// all, so a renamed series read `Signal (au)` in a facet panel on screen
// while the flat plot beside it read `Loop 1`. `buildOpts` resolves a series'
// legend as `args.seriesLabels?.[i] ?? (unit ? "label (unit)" : label)`, so
// handing it the panel's own channel-keyed renames is the whole fix — and it
// is the exact rule `lib/figureSpecFacets.ts` applies on the export side
// (`seriesDisplayLabel`), which is what makes the two legs agree.
//
// FEATURE-001 (per-channel STYLES, same shape as the renames): a style is per
// CHANNEL too, and until the fix the facet grid passed no `seriesStyles` to
// `buildOpts` at all, so a chosen dash / width / colour / marker stopped
// mattering the moment a plot was faceted. The decision the entry asked for
// is ONE style per channel, applied in every panel: the grid shares the flat
// plot's channel-keyed `seriesStyles`, and `facetPanelStyles` projects it
// through each panel's OWN `channels` list -- never a `y_keys`-index list,
// because panels with default Y resolve their channels per row-slice and can
// differ from each other (the trap that sank the first two attempts). The
// export side (`lib/figureSpecFacets.buildFacetSpecs`) ships each panel
// series' own channel's style by the same projection.

import uPlot from "uplot";

import type { FacetPanel } from "../../lib/facet";
import { cellSize, type xZoomSyncHook } from "../../lib/multipanel";
import { titleBandPx } from "../../lib/textFontCss";
import { PATH_BUILDER_OPTS } from "../../lib/uplotPaths";
import type { SeriesStyle } from "../../lib/types";
import { buildOpts, type BuildOptsArgs } from "../../lib/uplotOpts";
import { alignGutters, resizeAligned, sharedGutters } from "./panelGutters";
import { boxCursor, clampBoxDragToPanel, panelRangeSelect, withBoxHooks, type PanelBoxHandler } from "./panelBoxSelect";
import { mountUPlot } from "../../lib/mountUPlot";

/** Everything a facet cell's `buildOpts` call needs that is the SAME for
 *  every panel. `width`/`height` (the computed cell size), `title` (the
 *  panel's level label) and `seriesLabels` (its channel-keyed renames) are
 *  per-panel and supplied by `renderFacetGrid` itself. */
export type FacetCellOpts = Omit<
  BuildOptsArgs,
  "width" | "height" | "title" | "seriesLabels" | "linearPaths" | "pointsPaths"
>;

export interface FacetGridArgs {
  panels: readonly FacetPanel[];
  /** Per-channel legend renames (the store's `seriesLabels`), projected onto
   *  each panel's own `channels` list. */
  seriesLabels: Record<number, string>;
  /** Per-channel styles (the store's `seriesStyles`), projected the same way
   *  (`facetPanelStyles`, FEATURE-001). */
  seriesStyles: Record<number, SeriesStyle>;
  grid: { rows: number; cols: number };
  gap: number;
  /** uPlot cursor-sync group; see `MULTIPANEL_SYNC_KEY`. */
  syncKey: string;
  /** The shared x-zoom/pan propagation hook — one instance for the whole
   *  panel set, created by the caller so it can read the live instance list. */
  onSetScale: ReturnType<typeof xZoomSyncHook>;
  /** The host box to lay the grid out in (the caller's
   *  `clientWidth || 600` / `clientHeight || 400`), reused as the resize
   *  fallback. */
  box: { w: number; h: number };
  cell: FacetCellOpts;
  /** P1.4 residual 3: an ENCODED grid's per-panel series styles and finished
   *  legend text (`Stage/useFacetEncoding`), in place of the channel renames. */
  encoded?: { styles: readonly (readonly SeriesStyle[])[]; labels: readonly (readonly string[])[] };
  /** The Select rows box drawn inside a panel (`usePanelBoxSelect`). */
  onBox?: PanelBoxHandler;
}

/** A style as a facet cell draws it: spline / size-by / drop lines are not drawn in facet grids (the export warns the
 *  same); the rug is (plan item 20). */
export const facetCellStyle = (s: SeriesStyle | undefined): SeriesStyle | undefined => s && { ...s, connect: undefined, dropLines: undefined, sizeBy: undefined };

/** The `buildOpts` style list of one UNENCODED facet panel: the channel-keyed
 *  `styles` projected through the panel's own `channels` (FEATURE-001). */
export function facetPanelStyles(
  panel: Pick<FacetPanel, "channels">,
  styles: Record<number, SeriesStyle>,
): (SeriesStyle | undefined)[] {
  return panel.channels.map((ch) => styles[ch]);
}

/** The px a panel's title takes ABOVE its plot: uPlot's `height` is the canvas only, its title div (`titleBandPx`: the
 *  stylesheet's line, or a bigger one for `font`) comes on top, so the plot gives that much of the cell up. A grid whose
 *  panels carry no title gives up nothing. Without it a 3 x 3 grid ran 24 px per row past the stage and cut the last
 *  row's x axis (item 52 looked at it). */
const titleRoom = (font: FacetCellOpts["titleFont"], titled: boolean): number => (titled ? titleBandPx(font) : 0);

/** Build one uPlot per facet panel into `host` (which the caller has already
 *  emptied) and return them in panel order. */
export function renderFacetGrid(host: HTMLDivElement, args: FacetGridArgs): uPlot[] {
  const { cellW, cellH } = cellSize(args.box.w, args.box.h, args.grid, args.gap);
  const plotH = Math.max(1, cellH - titleRoom(args.cell.titleFont, args.panels.some((p) => !!p.label)));
  const shared = new Map<number, number>();
  const plots = args.panels.map((p, i) => {
    const div = document.createElement("div");
    host.appendChild(div);
    const opts = buildOpts(p.payload, {
      ...args.cell,
      width: cellW,
      height: plotH,
      title: p.label,
      // `channels[i]` is the dataset channel behind `payload.series[i]`,
      // carried by the panel because the default (null `yKeys`) channel list
      // is resolved per row-slice and can differ panel to panel.
      seriesLabels: args.encoded ? [...args.encoded.labels[i]] : p.channels.map((ch) => args.seriesLabels[ch]),
      // Spline / size-by / drop lines are not drawn in facet grids (the export warns the same).
      seriesStyles: (args.encoded ? [...args.encoded.styles[i]] : facetPanelStyles(p, args.seriesStyles)).map(facetCellStyle),
      ...PATH_BUILDER_OPTS,
      onRangeSelect: panelRangeSelect(args.onBox, "facet", i),
    });
    opts.cursor = boxCursor(opts, args.cell.tool, { key: args.syncKey });
    opts.hooks = withBoxHooks(opts, [args.onSetScale]);
    sharedGutters(opts, shared); // a column's x ticks line up row to row
    const plot = mountUPlot(opts, p.payload.data, div);
    clampBoxDragToPanel(plot, args.cell.tool);
    return plot;
  });
  alignGutters(plots, shared);
  return plots;
}

/** Re-size an already-built facet grid to `host`'s current box — the
 *  ResizeObserver half, kept beside the build so the two can never disagree
 *  about how a cell's size is computed. `fallback` is the box the grid was
 *  BUILT at, used when the host reports 0 (detached/hidden), exactly as the
 *  in-hook version's captured `w`/`h` did. */
export function resizeFacetGrid(
  host: HTMLDivElement,
  plots: readonly uPlot[],
  grid: { rows: number; cols: number },
  gap: number,
  fallback: { w: number; h: number },
  titleFont?: FacetCellOpts["titleFont"],
): void {
  const w = host.clientWidth || fallback.w;
  const h = host.clientHeight || fallback.h;
  const { cellW, cellH } = cellSize(w, h, grid, gap);
  const plotH = Math.max(1, cellH - titleRoom(titleFont, plots.some((u) => !!u.root?.querySelector(".u-title"))));
  resizeAligned(plots, () => plots.forEach((u) => u.setSize({ width: cellW, height: plotH })));
}

// The floating plot legend. Each entry is click-to-hide (interactive legend) and
// double-click-the-label-to-rename (the rename overrides the channel's display label
// everywhere — legend, cursor readout, solo-axis label). Overlays (fit/peak/
// baseline — index ≥ plotted.length) are display-only: not toggleable, not
// renameable. Extracted from PlotStage to keep that component lean.

import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";

import { CHANNEL_DND, encodeChannelDrag } from "../../lib/dragaxis";
import { colorScaleLegendEntries, type ColorScatterSpec } from "../../lib/colorscatter";
import { lazyRegion } from "../../lib/lazyRegion";
import { legendNonCurves } from "../../lib/legendCurves";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import type { DefaultTrace, SeriesStyle } from "../../lib/types";
import { RichText } from "../primitives";
import { openFigureDialog } from "../../store/figureDialogs";
import { useActiveDataset, useApp } from "../../store/useApp";
import ColorScaleChip from "./ColorScaleChip";
import LegendSample from "./LegendSample";
import { loadMarks, marks, marksPending, useMarksVersion } from "../../lib/marksLoader";
import { legendRowStyle } from "./legendRowStyle";
import { SERIES_VARS, type SeriesCycle } from "../../lib/seriesStyleCycle";
import { useLegendBox } from "./useLegendBox";
import { useLegendKeys } from "./legendKeys";
import { beginLegendDrag, endLegendDrag, preloadLegendDrag } from "../../lib/legendDrag";
import { editLegendRow, RICH_ROW_TITLE } from "../../store/inPlaceLegend";
import { withUnit } from "../../lib/uplotOpts";
import { waterfallLegendOrder } from "../../lib/waterfallOffset";
import { IconButton } from "../primitives/IconButton";
import Icon from "../primitives/Icon";
import { ARROW_DOWN, ARROW_UP } from "../../lib/glyphPaths";

const LegendResizeHandles = lazyRegion(() => import("./LegendResizeHandles"), "Legend resize handles");
const MoreLegends = lazyRegion(() => import("./MoreLegends"), "More legends"); // the legends after the first: only a plot that holds one loads it
const LegendRowMenu = lazyRegion(() => import("./LegendRowMenu"), "Legend row menu"); // the right-click menu: its items load on the first right-click

const ROW_KEYS = " · right-click for more · keys: Space hides, Enter renames, Ctrl+↑↓ reorders, Shift+arrows move";

export interface PlotLegendProps {
  series: PlotSeriesSpec[];
  /** Per-display-series style overrides (for the swatch color), 1:1 with series. */
  styleList?: (SeriesStyle | undefined)[];
  /** P1.4 (`Stage/usePlotEncoding`): an encoded render's FINISHED legend text
   *  per series, winning over the channel's rename — which the encoded name
   *  already carries — exactly as the canvas labels it. Absent elsewhere. */
  labels?: (string | undefined)[];
  /** P3.3 (`lib/seriesStyleCycle.ts`): the SAME display positions the canvas
   *  beside this legend was built with. Absent = no cycle, which is what every
   *  legend rendered next to an uncycled plot passes. Without it the swatch
   *  would show the raw stored style and contradict the line it labels. */
  seriesCycle?: SeriesCycle;
  /** Dataset channel index for each plotted display-series (overlays excluded). */
  plotted: number[];
  /** Per-display-series visibility (true = hidden), 1:1 with series. */
  hidden?: boolean[];
  /** Series a log axis has nothing to draw for (lazy `lib/logOffSeries`), 1:1 with series: the row says so, in `note`. */
  offLog?: { off: boolean[]; note: string; title: string } | null;
  /** Colour-mapped-scatter specs (MAIN #14) — drives the colorbar chip below
   *  the series list (min/max labels + a colormap gradient strip) whenever at
   *  least one series is colour-mapped. */
  colorByColumns?: Map<number, ColorScatterSpec>;
  /** Whether the plot's EFFECTIVE background (item 18) reads as dark — feeds
   *  the same `resolveDrawColor` contrast check the canvas stroke uses, so a
   *  legend swatch never shows an invisible literal colour the canvas line
   *  itself already substituted. */
  isDarkBg?: boolean;
  /** The achromatic ink token to substitute a low-contrast literal swatch
   *  colour with (see `resolveDrawColor`) — the live `resolvePlotBg` token,
   *  not a hardcoded default, so it re-themes/re-resolves on a background
   *  switch exactly like the canvas does. */
  inkColor?: string;
  /** Global trace fallback when a series has no explicit style. */
  defaultTrace?: DefaultTrace;
  /** How many leading rows the canvas' waterfall staggered
   *  (`waterfallStaggeredRows` of the display payload); 0/absent = none. Those
   *  rows list the TOP trace first, as the export legend does. */
  staggeredRows?: number;
  /** The display payload's `yShift`: rows that share a shift (the cross sections of one measurement) keep their order. */
  rowShift?: readonly number[];
  /** The polar plot's legend: its rows are not hidden, moved or sent to an axis (it draws every curve, in its columns' order), and an
   *  auto legend stands beside the circle (the export's "outside right"). Absent everywhere else. */
  polar?: boolean;
}

export default function PlotLegend(props: PlotLegendProps) {
  const {
  series,
  styleList,
  labels,
  seriesCycle,
  plotted,
  hidden,
  offLog,
  colorByColumns,
  isDarkBg = true,
  inkColor,
  defaultTrace,
  staggeredRows = 0,
  rowShift,
  polar,
  } = props;
  const active = useActiveDataset();
  const hiddenChannels = useApp((s) => s.hiddenChannels);
  const toggleHidden = useApp((s) => s.toggleHidden);
  const seriesLabels = useApp((s) => s.seriesLabels);
  const setSeriesOrder = useApp((s) => s.setSeriesOrder);
  // Static mode (decode #52): an applied Origin figure renders a clean,
  // read-only legend — no reorder arrows, no row click/dblclick/drag/context
  // handlers, hidden channels omitted (not greyed). The BOX itself stays
  // draggable (still Origin-like). Default false keeps the full interactive
  // legend for every ordinary plot.
  const legendStatic = useApp((s) => s.legendStatic);
  const legendFont = useApp((s) => s.legendFont);
  const moreLegends = useApp((s) => s.moreLegends);
  // The box look and rows (`PlotView.legendLook`): read through the marks chunk a view with a look loads; undefined = as it always was.
  const rawLook = useApp((s) => s.legendLook);
  useMarksVersion();
  const lm = marks();
  const look = lm?.readLegendLook(rawLook);
  useEffect(() => { if (rawLook && !marks()) void loadMarks(); }, [rawLook]);
  // Re-audit #12: a hidden column that is not a curve (an error, Label,
  // Disregard or secondary-X column) is left out, as Origin's legend lists
  // only what the graph draws (lib/legendCurves.ts).
  const errKeys = useApp((s) => s.errKeys);
  const nonCurves = useMemo(() => legendNonCurves(active, errKeys), [active, errKeys]);
  const omitted = (i: number): boolean =>
    (!!lm && lm.legendRowLeftOut(look, plotted, i)) || ((hidden?.[i] ?? false) && (legendStatic || i >= plotted.length || nonCurves.has(plotted[i]))); // a hidden overlay row is a hidden curve's grey "(left out)" companion: no row
  // R2: the title heads the legend in BOTH modes, as the export draws it; a
  // blank title draws no heading.
  const legendTitle = useApp((s) => s.legendTitle)?.trim() || null;
  // Under a waterfall the rows list the TOP trace first (figures audit #19).
  const up = staggeredRows >= 2 ? 1 : -1;
  const rowOrder = waterfallLegendOrder(series.length, staggeredRows, rowShift);
  const titleId = useId();
  useEffect(preloadLegendDrag, []);
  const tool = useApp((s) => s.plotTool);
  const legendBox = useLegendBox(tool);
  const [menu, setMenu] = useState<{ x: number; y: number; channel: number; i: number } | null>(null);

  // Colorbar chip (MAIN #14): one row per colour-mapped series, a minimal
  // inline affordance (gradient strip + min/max) — there's no map-stage
  // canvas colorbar to reuse here (that renderer's rect math is tied to its
  // OWN canvas layout, not this DOM legend), so this is deliberately simple.
  const colorScales =
    active && colorByColumns && colorByColumns.size > 0
      ? colorScaleLegendEntries(active.data, colorByColumns)
      : [];

  const defaultLabel = (s: PlotSeriesSpec) => s.legend ?? withUnit(s.label, s.unit);
  // A row's finished text. An EMPTY one has no legend row (the series stays
  // plotted), exactly as the export's matplotlib legend drops a zero-length label.
  const rowText = (s: PlotSeriesSpec, i: number) =>
    i < plotted.length ? (labels?.[i] ?? seriesLabels[plotted[i]] ?? defaultLabel(s)) + (active?.columnProps?.[plotted[i]]?.type === "text" ? " (text, not plotted)" : "") : defaultLabel(s);
  const drawnRows = (lm ? lm.legendRowOrder(look, plotted, rowOrder) : rowOrder).filter((i) => series[i] !== undefined); // an order naming a row that is not drawn is skipped, never read (TEA Graph13)
  const rowKeys = useLegendKeys(drawnRows.filter((i) => i < plotted.length && !omitted(i) && rowText(series[i], i) !== "").map((i) => plotted[i]));
  // Static mode omits hidden rows too (below), so they do not count.
  const anyRow = series.some((s, i) => rowText(s, i) !== "" && !omitted(i));
  // Origin's habit: double-click a row's symbol to edit that plot; the label is typed in place (Alt: the Legend popup).
  // Anywhere else on the legend falls through to the box, which opens the Legend popup.
  const onRowDoubleClick = (e: React.MouseEvent, channel: number, i: number, text: string, rich: boolean) => {
    const t = e.target as HTMLElement;
    if (e.altKey) openFigureDialog({ kind: "legend" });
    else if (t.closest(".qzk-legend-toggle") && !legendStatic) openFigureDialog({ kind: "plotDetails", channel });
    else if (t.closest(".qzk-legend-label")) editLegendRow(t.closest(".qzk-legend-label")!, channel, text, defaultLabel(series[i]), rich);
  };
  // Reorder a plotted series by swapping it with its neighbor in the current draw
  // order, then persist the full new order (a permutation of `plotted`).
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= plotted.length) return;
    const order = [...plotted];
    [order[i], order[j]] = [order[j], order[i]];
    setSeriesOrder(order);
  };

  /** Type a plotted row's label in place. */
  const editRow = (channel: number) => {
    const at = legendBox.boxRef.current?.querySelector(`[data-channel="${channel}"] .qzk-legend-label`);
    const k = plotted.indexOf(channel);
    if (at && k >= 0) editLegendRow(at, channel, rowText(series[k], k), defaultLabel(series[k]), !!lm?.legendRowRich(look, channel, rowText(series[k], k)));
  };

  // No rows, no title, no colour scale: no box, as the export draws no legend.
  const cols = (rows: ReactNode[]): ReactNode => (lm ? lm.inColumns(look, rows) : rows); // the rows in columns when the legend look asks
  const more = moreLegends?.length ? <MoreLegends legends={moreLegends} {...props} font={legendFont} seriesLabels={seriesLabels} interactive /> : null;
  if (!anyRow && !legendTitle && colorScales.length === 0) return more;
  if (rawLook && marksPending()) return null; // a look is drawn once its chunk is here, never first without it
  const visibleCount = plotted.filter((c) => !hiddenChannels.includes(c)).length;
  // "auto" past the palette's eight shown series: a column outside the frame
  // (shell.css; the export's "outside right"). Else lib/legendAutoPlace's corner.
  const pos = legendBox.legendPos === "auto" && (polar || visibleCount > SERIES_VARS.length) ? "out" : legendBox.legendPos;

  return (
    <>
    <div
      ref={legendBox.boxRef}
      // Precedence (decode #52): frame anchor > free container fraction > corner
      // preset. A frame-anchored or free position drops the corner class.
      className={`qzk-glass qzk-legend ${legendBox.isFree ? "" : pos}${legendFont?.bold ? " fb" : ""}${legendFont?.italic ? " fi" : ""}`}
      style={{ ...legendBox.style, ...lm?.legendLookCss(look), "--lg-fs": legendFont?.size && `${legendFont.size}px` } as CSSProperties}
      onMouseDown={legendBox.onBoxMouseDown}
      onDoubleClick={legendBox.onBoxDoubleClick}
      title={tool === "pointer" ? "Drag to move · drag an edge or corner to resize · double-click for legend formatting" : undefined}
      role="group"
      aria-label={legendTitle ? undefined : "Plot legend"}
      aria-labelledby={legendTitle ? titleId : undefined}
    >
      {tool === "pointer" && <LegendResizeHandles boxRef={legendBox.boxRef} />}
      <div className="qzk-legend-content">
      {/* Decode #52 / R2: the bold legend title heading, drawn above the
          entries INSIDE the content wrapper so fit-to-contents sizing includes
          it (rich-text so `\g(q)`→θ etc. render). */}
      {legendTitle ? (
        <div className="it qzk-legend-title" id={titleId}>
          <RichText text={legendTitle} />
        </div>
      ) : null}
      {cols(drawnRows.map((i) => {
        const s = series[i];
        // Swatch + sample: shared with the background window's read-only
        // legend (`legendRowStyle`), so focus never changes how a row looks.
        const { swatch, sample: sampleStyle } = legendRowStyle(s, i, styleList, seriesCycle, isDarkBg, inkColor);
        // Plotted channels are click-to-toggle + double-click-to-rename; overlays
        // (i ≥ plotted.length) are not. Refuse to hide the last visible series.
        const isChannel = i < plotted.length;
        const channel = isChannel ? plotted[i] : -1;
        const isHidden = hidden?.[i] ?? false;
        // Static (Origin) legend: omit hidden channels entirely rather than
        // showing them greyed + struck through — Origin's legend never lists
        // the error/secondary-X columns it doesn't draw (decode #52).
        if (omitted(i)) return null;
        const text = rowText(s, i);
        if (text === "") return null;

        // Static mode strips ALL per-row interactivity (decode #52): the
        // legend is a faithful read-only Origin block. `interactive` gates
        // every handler + the reorder arrows below in one place.
        const interactive = isChannel && !legendStatic;
        const live = interactive && !polar; // a polar plot draws every curve in its columns' order: no hide, no move, no axis
        const onToggle = live
          ? () => {
              if (!isHidden && visibleCount <= 1) return;
              toggleHidden(channel);
            }
          : undefined;
        // UX-A: with the Pointer tool a row click SELECTS its curve (the lazy
        // PlotSelectionLayer reads `data-channel`); visibility is the swatch's
        // own toggle, or Alt+click on the row. Other tools keep click-toggles.
        const onClick = live
          ? (e: React.MouseEvent) => {
              if (tool !== "pointer" || e.altKey) onToggle?.();
            }
          : undefined;
        const labelId = `${titleId}-r${i}`;
        const richRow = isChannel && !!lm?.legendRowRich(look, channel, text); // spans: only the popup edits those
        const draggable = live && !!active;
        const keys = live
          ? rowKeys(channel, {
              toggle: () => onToggle?.(),
              edit: () => editRow(channel),
              reorder: (by) => move(i, (by < 0 ? up : -up) as -1 | 1),
            })
          : null;
        return (
          <div
            className="it"
            key={s.label}
            data-channel={interactive ? channel : undefined}
            data-live={live || undefined} // its drag is its own (reorder, axis band, plot)
            draggable={draggable}
            onDragStart={
              draggable
                ? (e) => {
                    e.dataTransfer.setData(
                      CHANNEL_DND,
                      encodeChannelDrag({ datasetId: active!.id, channel }),
                    );
                    e.dataTransfer.effectAllowed = "copyMove"; // an axis band copies the channel's role; another plot window moves (Ctrl: copies) the curve
                    const box = legendBox.boxRef.current ?? undefined;
                    const at = box?.getBoundingClientRect();
                    beginLegendDrag({ datasetId: active!.id, channel, plotted, flip: up === 1, box, grab: at && [e.clientX - at.left, e.clientY - at.top] });
                  }
                : undefined
            }
            onDragEnd={draggable ? endLegendDrag : undefined}
            onClick={onClick}
            onDoubleClick={isChannel ? (e) => onRowDoubleClick(e, channel, i, text, richRow) : undefined} // a static (imported) legend too: the label types in place
            onContextMenu={
              live
                ? (e) => {
                    e.preventDefault();
                    e.stopPropagation(); // don't fall through to the stage axes menu
                    setMenu({ x: e.clientX, y: e.clientY, channel, i });
                  }
                : undefined
            }
            title={
              polar && interactive
                ? "Double-click: swatch edits, label renames"
                : interactive
                ? (tool === "pointer"
                    ? "Click selects · swatch or Alt+click hides/shows · double-click: swatch edits, label renames · drag: reorder, move the legend, or onto an axis"
                    : "Click hides/shows · double-click: swatch edits, label renames · drag: reorder, or onto an axis") + ROW_KEYS
                : undefined
            }
            style={{
              opacity: isHidden || offLog?.off[i] ? 0.5 : 1,
              textDecoration: isHidden ? "line-through" : "none",
            }}
          >
            {/* The show/hide toggle: the swatch, a checkbox named by its
                series. Click or Space/Enter toggles (same last-visible guard);
                Shift+F10 opens the row's menu, where Rename lives. */}
            <span
              className="qzk-legend-toggle"
              role={live ? "checkbox" : undefined}
              aria-checked={live ? !isHidden : undefined}
              aria-labelledby={live ? labelId : undefined}
              // Fallback name when the label span renders empty (UX8-I).
              aria-label={live ? defaultLabel(s) : undefined}
              {...keys}
              data-tip={live ? "Show or hide curve" : undefined}
              title={live ? "" : undefined} // keeps the row's long native title off the swatch
              onClick={
                live
                  ? (e) => {
                      e.stopPropagation(); // the row's own click must not toggle again
                      onToggle?.();
                    }
                  : undefined
              }
            >
              <LegendSample color={swatch} style={sampleStyle} defaultTrace={defaultTrace} filled={s.selected} lenEm={look?.swatch} />
            </span>
            {/* Rich-text rename support (GOTO #5): `$...$` renders as math. */}
            <span className="qzk-legend-label" id={labelId} title={richRow ? RICH_ROW_TITLE : text}>
              {(isChannel && lm?.legendRowRich(look, channel, text)) || <RichText text={text} />}
              {offLog?.off[i] && <span className="qzk-legend-off" title={offLog.title} style={{ opacity: 0.6, fontStyle: "italic", marginLeft: 6 }}>({offLog.note})</span>}
            </span>
            {live && plotted.length > 1 && (
              <span className="qzk-legend-reorder">
                {/* ▲ always moves the row UP the list: earlier in draw order,
                    or under a waterfall (rows listed top trace first) later. */}
                {[up, -up].map((dir) => (
                  <IconButton
                    key={dir}
                    label={dir < 0 ? "Move earlier" : "Move later"}
                    description={dir < 0 ? "Move earlier (draw under)" : "Move later (draw over)"}
                    tabIndex={-1} // the legend is one tab stop: Ctrl+Up / Down reorders from the keyboard
                    disabled={dir < 0 ? i === 0 : i === plotted.length - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      move(i, dir as -1 | 1);
                    }}
                  >
                    {dir === up ? <Icon d={ARROW_UP} /> : <Icon d={ARROW_DOWN} />}
                  </IconButton>
                ))}
              </span>
            )}
          </div>
        );
      }))}
      {colorScales.map((cs, i) => (
        <ColorScaleChip key={`cbar-${i}`} scale={cs} />
      ))}
      </div>
      {menu && (
        <LegendRowMenu
          menu={menu}
          plotted={plotted}
          onClose={() => setMenu(null)}
          onRename={editRow}
        />
      )}
    </div>
    {more}
    </>
  );
}

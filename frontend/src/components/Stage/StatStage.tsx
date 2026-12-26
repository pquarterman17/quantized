// Statistics stage (gap #16): a Canvas2D view over Box / Violin / Q-Q /
// Histogram+fit, entered via the "Statistics" toggle in PlotToolbar — a
// store-boolean early-return alongside polarMode/stackMode, NOT a 4th Stage
// tab (box/violin is a view of the SAME dataset, like polar). Mirrors
// PolarStage's self-contained Canvas2D structure; MapStage's own floating
// picker toolbar is the precedent for the mode/column controls. Thin: all
// state lives in useStatStage, all math in lib/statstage + statRender.
//
// This file is the thin FOCUSED-window wrapper (MULTI_PLOT_PLAN item 15): it
// feeds `useStatStage` the live singleton store fields and owns the
// mode/column toolbar; the canvas lifecycle lives in `StatStageCanvas` (the
// props-driven core a background window renders from its own `PlotView`
// snapshot — `windows/BackgroundAltModes.tsx`).

import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";

import { runQuickExport } from "../../lib/exportFigureView";
import { withTextGroupChannels } from "../../lib/groupableColumns";
import type { StatMode } from "../../lib/statstage";
import { setStatHideEmptyLevels, setStatMarks, setStatPicks, setStatShowGroupN, setStatShowSummary } from "../../store/statLevelOptions";
import { openFigureDialog } from "../../store/figureDialogs";
import { useActiveDataset, useApp } from "../../store/useApp";
import { Checkbox } from "../primitives/Checkbox";
import { SegmentedControl } from "../primitives/SegmentedControl";
import { Button, Select } from "../primitives";
import StatDist2Controls from "./StatDist2Controls";
import StatDist3Controls from "./StatDist3Controls";
import StatParetoControls from "./StatParetoControls";
import StatFacetPicker from "./StatFacetPicker";
import { isDistGroupMode } from "./statDrawKinds";
import StatDistControls from "./StatDistControls";
import StatMarksControls from "./StatMarksControls";
import StatGroupBrackets from "./StatGroupBrackets";
import StatPageMarksControls, { StatXBoxToggle } from "./StatPageMarksControls";
import { starsNoteOf } from "./statPageMarks";
import StatStagePlot, { footPx } from "./StatStagePlot";
import StatNotices from "./StatNotices";
import { useStatFigureMenu } from "./useStatFigureMenu";
import PlotRowRangeChip from "./PlotRowRangeChip";
import StatSummaryTable from "./StatSummaryTable";
import { useStatGroupSelection } from "./useStatGroupSelection";
import { useInBar } from "../../lib/barPlacement";
import { useToolsClearance } from "./useToolsClearance";
import { useStatAxisFields } from "./useStatAxisFields";
import { statEditSources } from "../../store/inPlaceStatLegend";
import { useStatStage } from "./useStatStage";
import { useRegisterStatStageExporter } from "./useStatStageExport";
import { xBreakRefusal } from "../../lib/statBreaks";
import { focusedXBreaks } from "./useEffectiveComposition";
import { statInsetRefusalOf } from "./statInsetDomain";
import { INSET_MODE } from "../../lib/plotToolbarDefs";
import ToolbarIcon from "./ToolbarIcons";
import StatTrayToggle, { TRAY_OPEN_SHARE, trayStartsOpen, useTrayRowCap } from "./StatTrayToggle";
import Icon from "../primitives/Icon";
import { DOWNLOAD, GRID } from "../../lib/glyphPathsPanels";

const MODE_OPTIONS: { value: StatMode; label: string }[] = [
  { value: "box", label: "Box" },
  // "strip" (JMP_GAP J5 #3): a points-only categorical plot, same category
  // slots as box but no quartile/whisker glyph.
  { value: "strip", label: "Strip" },
  { value: "violin", label: "Violin" },
  { value: "qq", label: "Q-Q" },
  { value: "histogram", label: "Histogram" },
  { value: "cdf", label: "CDF" },
  { value: "marginal", label: "Marginal" },
  { value: "ridgeline", label: "Ridgeline" },
  { value: "sideviolin", label: "Half / split violin" },
  { value: "paired", label: "Paired" },
  { value: "lollipop", label: "Lollipop" },
  { value: "pareto", label: "Pareto" },
  { value: "bar", label: "Bar" },
];

/** The summary table's dock width, px (P2.6 box 4). */
const DOCK_WIDTH = 340;

const BAR_STACK_OPTIONS: { value: "grouped" | "stacked" | "percent"; label: string }[] = [
  { value: "grouped", label: "Grouped" },
  { value: "stacked", label: "Stacked" },
  { value: "percent", label: "100 %" },
];

export default function StatStage() {
  const theme = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const titleFont = useApp((s) => s.titleFont); // a facet grid's panel titles and legends (#1276)
  const legendFont = useApp((s) => s.legendFont);
  const legendLook = useApp((s) => s.legendLook);
  const showLegend = useApp((s) => s.showLegend);
  const plotTitle = useApp((s) => s.plotTitle);
  const setStatMode = useApp((s) => s.setStatMode);
  const setPlotTitle = useApp((s) => s.setPlotTitle);
  const setInsetMode = useApp((s) => s.setInsetMode);
  const storeActive = useActiveDataset();
  const active = useMemo(() => (storeActive ? withTextGroupChannels(storeActive) : null), [storeActive]); // CSV text columns join the group / facet pickers
  const yKeys = useApp((s) => s.yKeys);
  const xKey = useApp((s) => s.xKey);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const errKeys = useApp((s) => s.errKeys);
  const statStageSeed = useApp((s) => s.statStageSeed);
  const clearStatStageSeed = useApp((s) => s.clearStatStageSeed);
  // P2.6 box 2: persisted with the plot (PlotView), so they ride the .dwk.
  const hideEmptyLevels = useApp((s) => s.statHideEmptyLevels);
  const showGroupN = useApp((s) => s.statShowGroupN);
  const seriesLabels = useApp((s) => s.seriesLabels); // an Origin legend's captions name the bars' series
  const showSummary = useApp((s) => s.statShowSummary); // box 4's table, persisted likewise
  const rowRange = useApp((s) => s.rowRange); // the plot's row window
  const marks = useApp((s) => s.statMarks); // P2.6 box 1, persisted likewise
  const picks = useApp((s) => s.statPicks); // plot type, columns, options — persisted likewise
  // Any X break the line plot holds: the Axis dialog's rows, or Break x-axis at gaps (the focused document's `axisBreaks.x`, or a live break arrangement). Never drawn here: the note says why (`xBreakRefusal`).
  const hasXBreaks = useApp((s) => !!s.xFmt.breaks?.length || !!focusedXBreaks(s)?.length || s.composition?.kind === "break");
  const yBreaks = useApp((s) => s.yFmt.breaks); // the Y axis' elided stretches: drawn on the value axis of the item 20 variants
  const insetMode = useApp((s) => s.insetMode); // the magnifier: a few plot types take one (`statInsetRefusal`)
  const st = useStatStage({
    active,
    yKeys,
    xKey,
    seriesOrder,
    errKeys,
    rowRange,
    seed: statStageSeed,
    onSeedConsumed: clearStatStageSeed,
    hideEmptyLevels,
    showGroupN,
    seriesLabels,
    marks,
    onMarksChange: setStatMarks,
    picks,
    yBreaks,
    onPicksChange: setStatPicks,
    axes: useStatAxisFields(), // the page's axis settings: range, step, format, grid, titles (lib/statAxisView)
  });
  useRegisterStatStageExporter(st.exportFigure); // the app's Export / Copy / Send figure route here
  const starsNote = starsNoteOf(st.draw, st.dist2.extra, !!st.drawFacets);
  const insetWhy = insetMode ? statInsetRefusalOf(st.mode, st.draw, !!st.drawFacets) : null;
  const categorical = st.mode === "box" || st.mode === "violin" || st.mode === "bar" || st.mode === "strip";
  const ridge = isDistGroupMode(st.mode); // ridgeline, half / split violin, lollipop: groups like a violin, but no marks, facets or summary table
  // P2.6 box 4: the per-group summary table, linked both ways to the app's
  // row selection (useStatGroupSelection). The plot half of the link is on
  // whenever the plot is categorical; the table is opt-in (`statShowSummary`).
  // P2.6 review finding 6: only compute the table's per-group stats while
  // it's actually open — the plot half of the link needs only rows/keys.
  const sel = useStatGroupSelection(active, st.axes, hideEmptyLevels, showSummary);
  const dockOpen = categorical && showSummary;
  const inBar = useInBar(); // the plot and dock sit below the bar
  const [toolsRef, toolsClearance] = useToolsClearance();
  const [exporting, setExporting] = useState(false);
  const [noticeRoom, setNoticeRoom] = useState(0); // the band the notices take under the plot (StatNotices)
  const figureMenu = useStatFigureMenu(!!st.draw || !!st.drawFacets); // right-click: Copy figure / Export figure…
  const onRoom = useCallback((px: number) => setNoticeRoom(px), []);
  const [moreOpen, setMoreOpen] = useState(trayStartsOpen); // a short window starts with the first row only
  const trayRef = useTrayRowCap(toolsRef, TRAY_OPEN_SHARE, st.mode, categorical); // no row cut by the cap
  // ⤓ Export opens the SAME File > Export dialog (format, style, DPI) for this stat figure: the command finds
  // the focused stage's exporter (lib/statStageBridge) and reports the outcome in the status bar itself.
  async function onExport() {
    setExporting(true);
    try {
      await runQuickExport(useApp.getState);
    } finally {
      setExporting(false);
    }
  }

  const groupByOptions = [
    { value: "channel", label: "(per channel)" },
    ...st.categoricalCols.map((c) => ({ value: String(c.index), label: c.label })),
  ];
  const columnOptions = st.columns.map((c) => ({ value: String(c.index), label: c.label }));
  // Group R: the NESTED second factor. The already-chosen "group by" column is
  // omitted — nesting a column inside itself labels every box `lot = 0 / lot =
  // 0`. (`maskStaleCategoricalPicks` enforces the same rule on the value, for
  // the case where "group by" MOVES onto an already-picked second factor; this
  // list just stops the user from asking for it in the first place.)
  const thenByOptions = [
    { value: "none", label: "(none)" },
    ...st.categoricalCols
      .filter((c) => c.index !== st.groupCol)
      .map((c) => ({ value: String(c.index), label: c.label })),
  ];
  // P1.4 Color-by: only the group column or (box / violin / strip) the nest.
  const colourByOptions = [
    { value: "none", label: "(position)" },
    ...st.categoricalCols
      .filter((c) => c.index === st.groupCol || (st.mode !== "bar" && c.index === st.group2Col))
      .map((c) => ({ value: String(c.index), label: c.label })),
  ];
  return (
    <div className="qzk-stage" onContextMenu={figureMenu.onStageContextMenu}>
      <StatStagePlot
        draw={st.draw}
        drawFacets={st.drawFacets}
        theme={theme}
        accent={accent}
        sel={categorical ? sel : null}
        right={dockOpen ? DOCK_WIDTH + 8 : 0}
        top={toolsClearance}
        errorNote={st.errorNote}
        room={noticeRoom}
        onContextMenu={figureMenu.onContextMenu}
        titleFont={titleFont}
        legendFont={legendFont}
        legendLook={legendLook}
        showInset={insetMode && !insetWhy}
        showLegend={showLegend} title={plotTitle}
        onAxis={(axis, numberTick) => openFigureDialog({ kind: "axis", axis, ...(numberTick && axis !== "y2" ? { tab: "labels" as const } : {}) })} // a number tick opens the Tick labels tab
        onTitleEdit={setPlotTitle}
        {...statEditSources(active, st)}
      />
      {dockOpen && sel.summary && (
        <div
          className="qzk-glass"
          data-testid="stat-summary-dock"
          style={{ position: "absolute", top: Math.max(56, toolsClearance), right: 8, bottom: 44, width: DOCK_WIDTH, overflow: "auto", padding: 4 }}
        >
          <StatSummaryTable sel={sel} valueLabels={sel.summary.valueLabels} />
        </div>
      )}

      <div
        ref={trayRef}
        className="qzk-glass qzk-float-tools"
        style={{ gap: 10, padding: "6px 10px", flexWrap: "wrap", alignItems: "center", maxWidth: "calc(100% - 24px)", justifyContent: "center", maxHeight: `${TRAY_OPEN_SHARE * 100}%`, overflow: "auto" }}
      >
        {!inBar && <button
          aria-label="Cartesian plot"
          className="qzk-tool-btn active"
          title="Back to a cartesian plot"
          onClick={() => setStatMode(false)}
        >
          <Icon d={GRID} />
        </button>}
        {/* The flat plot's own toolbar entry (`INSET_MODE`): the palette's "Magnifier inset" is the same switch. */}
        <button
          aria-label={INSET_MODE.name}
          aria-pressed={insetMode}
          className={`qzk-tool-btn${insetMode ? " active" : ""}`}
          data-tip={INSET_MODE.name}
          data-tip-desc={insetWhy ?? INSET_MODE.desc}
          onClick={() => setInsetMode(!insetMode)}
        >
          <ToolbarIcon glyph={INSET_MODE.glyph} />
        </button>
        <span className="qzk-tool-sep" />
        <SegmentedControl className="qz-seg-wrap" aria-label="Plot mode" options={MODE_OPTIONS} value={st.mode} onChange={st.setMode} />
        <span className="qzk-tool-sep" />

        <div style={{ display: moreOpen ? "contents" : "none" }}>
        {(categorical || ridge) && (
          <>
            <Picker label="group by">
              <Select
                options={groupByOptions}
                value={st.groupCol == null ? "channel" : String(st.groupCol)}
                onChange={(e) =>
                  st.setGroupCol(e.target.value === "channel" ? null : Number(e.target.value))
                }
              />
            </Picker>
            {/* Nested second factor (Group R) -- one box per (group, then-by)
                cell. Box/Violin/Strip only: Bar's category slots come from a
                single column (it builds a category x series matrix, not a 1-D
                group list), so the hook holds the pick inert there and this
                hides it rather than showing a control that does nothing. */}
            {st.groupCol != null && st.mode !== "bar" && (
              <Picker label="then by">
                <Select
                  options={thenByOptions}
                  value={st.group2Col == null ? "none" : String(st.group2Col)}
                  onChange={(e) =>
                    st.setGroup2Col(e.target.value === "none" ? null : Number(e.target.value))
                  }
                />
              </Picker>
            )}
            {st.groupCol != null && st.group2Col != null && st.mode !== "bar" && (
              <StatGroupBrackets on={st.marks.tierBrackets === true} setMarks={st.setMarks} />
            )}
            {st.groupCol != null && st.mode !== "bar" && (
              <Picker label="value">
                <Select
                  options={columnOptions}
                  value={String(st.valueCol)}
                  onChange={(e) => st.setValueCol(Number(e.target.value))}
                />
              </Picker>
            )}
            {/* Every categorical mode facets, strip included (JMP_GAP J5 residual closed 2026-09-29: panels
                carry their own points), and the item 20 variants too (not the ridgeline). */}
            {st.mode !== "ridgeline" && <StatFacetPicker st={st} />}
            {/* P1.4 Color-by: a colour per level of one of the plot's own factors (lib/statColor). */}
            {st.groupCol != null && !ridge && (
              <Picker label="color by">
                <Select
                  options={colourByOptions}
                  value={st.colorCol == null ? "none" : String(st.colorCol)}
                  onChange={(e) => st.setColorCol(e.target.value === "none" ? null : Number(e.target.value))}
                />
              </Picker>
            )}
          </>
        )}

        {st.mode === "bar" && (
          <Picker label="layout">
            <SegmentedControl
              options={BAR_STACK_OPTIONS}
              value={st.barPercent ? "percent" : st.barStack ? "stacked" : "grouped"}
              onChange={st.setBarLayout}
            />
          </Picker>
        )}

        {/* P2.6 box 1: raw points, jitter, summary marker, error bars,
            connect-means and label options -- persisted on the PlotView. */}
        {categorical && (
          <StatMarksControls
            mode={st.mode} marks={st.marks} setMarks={st.setMarks} grouped={st.groupCol != null} stacked={st.barStack} errorColumn={st.errorColumn} comparisons={st.comparisons} faceted={st.facetCol != null}
          />
        )}

        {categorical && <StatPageMarksControls st={st} />}
        {ridge && <StatXBoxToggle st={st} />}

        {/* P2.6 box 2: an empty level keeps its slot (n=0) unless hidden;
            the per-group n captions are optional. Both persist (PlotView). */}
        {categorical && (
          <Checkbox checked={!hideEmptyLevels} onChange={(v) => setStatHideEmptyLevels(!v)} title="Keep levels with no usable data on the axis, marked n=0">
            empty levels
          </Checkbox>
        )}
        {categorical && (
          <Checkbox checked={showGroupN} onChange={setStatShowGroupN} title="Annotate each group's n above the graph">
            n
          </Checkbox>
        )}
        {categorical && (
          <Checkbox checked={showSummary} onChange={setStatShowSummary} title="Per-group summary table, linked to the row selection">
            summary
          </Checkbox>
        )}

        <StatDistControls st={st} />
        <StatDist2Controls st={st} />
        <StatDist3Controls st={st} />
        <StatParetoControls st={st} />
        </div>
        {moreOpen && <span className="qzk-tool-sep" />}
        <StatTrayToggle open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)} onShortStage={() => setMoreOpen(false)} />
        <Button
          size="sm"
          disabled={(!st.draw && !st.drawFacets) || exporting}
          onClick={() => void onExport()}
          title={
            st.drawFacets
              ? "Export this facet grid: opens the Export figure dialog (format, style, DPI)"
              : "Export this graph: opens the Export figure dialog (format, style, DPI)"
          }
        >
          <span><Icon d={DOWNLOAD} /> Export</span>
        </Button>
      </div>

      {!st.hasData && (
        <div
          className="qzk-ds-meta"
          style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}
        >
          Select a dataset to plot
        </div>
      )}
      <PlotRowRangeChip alt />
      {st.hasData && st.error && (
        <div
          className="qzk-ds-meta"
          data-testid="stat-stage-error"
          // Below the tool bar and click-through: this covered the mode tabs and pickers, so a mode that
          // errored (Paired with no "after" column) could not be left (acceptance pass 13, B3).
          style={{ position: "absolute", inset: 0, top: toolsClearance, pointerEvents: "none", display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}
        >
          {st.error}
        </div>
      )}
      <StatNotices st={st} ds={active} hasXBreaks={hasXBreaks} xBreakText={xBreakRefusal(st.mode)} insetWhy={insetWhy} starsNote={starsNote} right={dockOpen ? DOCK_WIDTH + 8 : 0} foot={footPx(st.errorNote)} onRoom={onRoom} />
      {figureMenu.menu}
    </div>
  );
}

// A compact labeled control for the float toolbar (mirrors MapStage's Picker).
function Picker({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
      {label}
      {children}
    </label>
  );
}

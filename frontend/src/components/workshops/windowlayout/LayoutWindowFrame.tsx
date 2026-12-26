// One DOCKED layout window (WORKSPACE_LAYOUT_PLAN P1, "Keyboard and
// accessibility"): a `role="region"` named by its title, with a title bar
// carrying the window menu, Maximize and Close (./WindowControls). A floating window uses the existing
// frames instead (PlotWindowFrame for a plot window, ToolWindow for Style), so
// move/resize keep one implementation each.
//
// Escape is never handled here: it does not close, dock or float a window.

import { useId } from "react";

import { BarWindow } from "../../../lib/barPlacement";
import type { Slot, WindowRef } from "../../../lib/windowLayout/types";
import { isWorkSurfaceWindow } from "../../../lib/workSurface";
import { useActionBar } from "../../../store/actionBar";
import { toggleMaximizeRef, useLayoutMaximize } from "../../../store/layoutMaximize";
import { useApp } from "../../../store/useApp";
import { focusRef, plotIdOf } from "../../../store/windowLayoutActions";
import { AnalysisTitle } from "./AnalysisTitle";
import { DataTitle } from "./DataWindow";
import { dragFromPointerDown } from "./layoutDrag";
import LayoutWindowContent from "./LayoutWindowContent";
import { useDockedGraphDrop } from "./useDockedGraphDrop";
import FirstPlotSummary from "../../windows/FirstPlotSummary";
import { deferFocusOnLegendPress } from "../../windows/legendPressFocus";
import { AxisZoneBands } from "../../Stage/AxisZoneBands";
import ToolTitle from "./ToolTitle";
import WindowControls, { UnsavedMark } from "./WindowControls";
import Icon from "../../primitives/Icon";
import { PLUS } from "../../../lib/glyphPaths";


export default function LayoutWindowFrame({ refId, slot, title }: { refId: WindowRef; slot: Slot; title: string }) {
  const titleId = useId();
  const id = plotIdOf(refId);
  const focused = useApp((s) => id !== null && s.focusedWindowId === id);
  // The frame that looks active is the one the Action bar acts on: a map, a worksheet or Data can hold the bar
  // while the store's focus stays on the plot behind it.
  const target = useActionBar((s) => s.target.ref === refId);
  const maximized = useLayoutMaximize((s) => s.ref === refId);
  // A map window's title bar says what it is, as the floating frame's chip does (UX pass 4 m-4).
  const isMap = useApp((s) => id !== null && s.plotWindows.find((w) => w.id === id)?.kind === "map");
  // The first plot's "How this was plotted" button: the focused XY plot window only (the store's view is its view).
  const isPlot = useApp((s) => id !== null && s.plotWindows.find((w) => w.id === id)?.kind === "plot");
  // Every docked plot tile takes graph data dropped on it, focused or not (floating windows do: PlotWindowFrame).
  const plotWin = useApp((s) => (id === null ? undefined : s.plotWindows.find((w) => w.id === id)));
  const drop = useDockedGraphDrop(plotWin, focused);
  return (
    <section
      className={`qzk-wl-frame${target ? " focused" : ""}${maximized ? " maximized" : ""}`}
      role="region"
      aria-labelledby={titleId}
      data-wl-window={refId}
      onPointerDownCapture={(e) => { if (focused || !deferFocusOnLegendPress(e, () => focusRef(refId))) focusRef(refId); }}
    >
      <div
        className="qzk-wl-title"
        role="group"
        aria-label={`${title} title bar`}
        tabIndex={-1}
        data-wl-focus={refId}
        title="Drag to dock or float the window; double-click to maximize."
        onDoubleClick={() => toggleMaximizeRef(refId)}
        onPointerDown={(e) => dragFromPointerDown(e, { ref: refId, title, docked: true })}
      >
        <span className="qzk-wl-title-text" id={titleId}>
          {title}
        </span>
        <UnsavedMark refId={refId} />
        {isMap && (
          <span className="qzk-wl-kind" title="Map window: 2-D map of the bound dataset">
            ▩ map
          </span>
        )}
        {focused && isPlot && <FirstPlotSummary />}
        {refId === "data" && <DataTitle />}
        {refId === "analysis" && <AnalysisTitle />}
        {refId.startsWith("tool:") && <ToolTitle id={refId.slice(5)} />}
        <WindowControls refId={refId} slot={slot} title={title} marker={false} />
      </div>
      {/* Graph and data windows are work surfaces (lib/focusReturn, deleteSelection): menus return focus here. */}
      <div className="qzk-wl-body" {...(isWorkSurfaceWindow(refId) ? { "data-work-surface": "", tabIndex: -1 } : undefined)} data-graph-drop={isPlot && plotWin?.datasetId ? "" : undefined} {...drop.props}>
        <BarWindow value={refId}>
          <LayoutWindowContent refId={refId} />
        </BarWindow>
        {drop.bands && <AxisZoneBands zone={drop.bands.zone} turned={drop.turned} />}
        {drop.adding && <div className="qzk-graph-drop-add" aria-hidden="true"><span><Icon d={PLUS} /> Add as curves</span></div>}
      </div>
    </section>
  );
}

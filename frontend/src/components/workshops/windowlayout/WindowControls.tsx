// The right end of a layout window's title bar, docked or floating: the unsaved mark, the window menu, Maximize or
// Restore, and Close. The same buttons in the same places for every window that has them.

import type { MouseEvent, PointerEvent } from "react";

import type { Slot, WindowRef } from "../../../lib/windowLayout/types";
import { editableFigureDirty } from "../../../store/figureLifecycle";
import { canMaximize, toggleMaximizeRef, useIsMaximized } from "../../../store/layoutMaximize";
import { useApp } from "../../../store/useApp";
import { isLastPlotWindow, LAST_PLOT_REASON } from "../../../store/windowLayoutActions";
import ToolbarIcon from "../../Stage/ToolbarIcons";
import { closeFromChrome } from "./chromeActions";
import DockButtons from "./DockButtons";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { CLOSE, DOT } from "../../../lib/glyphPaths";

// A press on a button is not a drag of the bar, and two quick ones are not its double-click.
const own = { onPointerDown: (e: PointerEvent) => e.stopPropagation(), onDoubleClick: (e: MouseEvent) => e.stopPropagation() };

/** The window shows a saved figure and has edits the saved one lacks. A graph never saved as a figure is not "unsaved":
 *  it is part of the project, whose own mark is in the app's title bar. */
function useFigureUnsaved(refId: WindowRef): boolean {
  return useApp((s) => {
    const win = s.plotWindows.find((w) => `plot:${w.id}` === refId);
    return win !== undefined && s.editableFigures.some((f) => f.id === win.document?.id) && editableFigureDirty(s, win);
  });
}

export function UnsavedMark({ refId }: { refId: WindowRef }) {
  return useFigureUnsaved(refId) ? (
    <span className="qzk-wl-unsaved" role="img" aria-label="unsaved figure changes" title="The saved figure lacks this window's latest changes: Save is in the window menu."><Icon d={DOT} solid /></span>
  ) : null;
}

/** A linked graph says which group it is in without a menu being opened. */
function LinkMark({ refId }: { refId: WindowRef }) {
  const group = useApp((s) => s.plotWindows.find((w) => `plot:${w.id}` === refId && w.kind === "plot")?.linkGroup ?? null);
  const name = `link group ${group}`;
  return group === null ? null : (
    <span className="qzk-wl-link" role="img" aria-label={name} title={`In ${name}: X range and crosshair follow its other graphs.`}>⧟{group}</span>
  );
}

export default function WindowControls({ refId, slot, title, marker }: { refId: WindowRef; slot: Slot | null; title: string; marker?: boolean }) {
  const lastPlot = useApp((s) => isLastPlotWindow(refId, s.plotWindows));
  const maximized = useIsMaximized(refId);
  const verb = maximized ? "Restore" : "Maximize";
  return (
    <>
      <LinkMark refId={refId} />
      <DockButtons refId={refId} slot={slot} title={title} marker={marker} />
      {canMaximize(refId, slot !== null) && (
        <Button variant="bare" type="button" className="qzk-wl-close" {...own} aria-label={`${verb} ${title}`} title={maximized ? "Put the window back in its place (or double-click the title bar)." : "Fill the desk with this window (or double-click the title bar)."} onClick={() => toggleMaximizeRef(refId)}>
          <ToolbarIcon glyph={maximized ? "❐" : "□"} />
        </Button>
      )}
      {/* The store keeps one plot window: say so on the button instead of a silent no-op. */}
      <Button variant="bare" type="button" className="qzk-wl-close" {...own} aria-label={`Close ${title}`} aria-disabled={lastPlot || undefined} title={lastPlot ? LAST_PLOT_REASON : "Close this window."} onClick={() => closeFromChrome(refId)}>
        <Icon d={CLOSE} />
      </Button>
    </>
  );
}

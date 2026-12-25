// The right-click menu of a Statistics plot: Copy figure and Export figure…, the same two commands the X-Y plot's menu runs
// (`usePlotStageActions.copyFigure`, `fileCommands` "export-figure"), so a stat figure is one right-click from the clipboard or
// the Export dialog. A window is focused by the click that opens its menu (`PlotWindowFrame`), and both commands act on the focused
// window's stage (`statStageBridge`), so the menu always acts on the plot that was right-clicked.
//
// It opens only on a right-click nothing else claimed: a note, a shape and the empty plot's own menu ("Add note here…", which
// lists these two as well) prevent the default first.
//
// A right-click on a BACKGROUND window raises it, and the focused window is another component (the window's own stage): the
// background plot cannot hold the menu through the swap. It leaves a request (`requestStatFigureMenu`, on the pointer-down that
// precedes the swap) and the `contextmenu` that follows lands on the stage that took its place, which opens the menu: on the window
// that was clicked. (Opening it any earlier is no use: the browser's own mouse-down closes a menu that is already open.)
import { useState, type MouseEvent, type ReactNode } from "react";

import { buildFileCommands } from "../../commands/fileCommands";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { runAction } from "../../store/commands";
import { useApp } from "../../store/useApp";
import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";

/** The two figure entries, for a menu that already exists (the empty plot's). */
export function statFigureItems(ready: boolean): ContextMenuItem[] {
  return [
    {
      label: "Copy figure",
      disabled: !ready,
      title: ready ? "Copy this graph to the clipboard, rendered like an export" : "Nothing to copy yet",
      run: () => void runLazy("Loading figure copy…", () => import("../../lib/copyFigureCommand")).then((m) => m.runCopyFigureCommand(useApp.getState), onLoadFailure),
    },
    {
      label: "Export figure…",
      disabled: !ready,
      title: ready ? "Open the Export figure dialog for this graph" : "Nothing to export yet",
      run: () => {
        const cmd = buildFileCommands(useApp.getState).find((a) => a.id === "export-figure");
        if (cmd) runAction(cmd);
      },
    },
  ];
}

let pending: { at: number } | null = null;
const FRESH_MS = 1500;

/** A background Statistics window's right-click (its pointer-down, before the window is raised): the `contextmenu` that follows opens the menu. */
export function requestStatFigureMenu(): void {
  pending = { at: Date.now() };
}

/** True once for a fresh request (and clears it). */
const takeRequest = (): boolean => {
  const fresh = pending !== null && Date.now() - pending.at < FRESH_MS;
  pending = null;
  return fresh;
};

export function useStatFigureMenu(ready: boolean): { onContextMenu: (e: MouseEvent) => void; onStageContextMenu: (e: MouseEvent) => void; menu: ReactNode } {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const open = (e: MouseEvent) => {
    e.preventDefault();
    setAt({ x: e.clientX, y: e.clientY });
  };
  // On the plot: any right-click nothing inside it claimed. Anywhere else in the stage (the swap that raised a background window may leave the pointer over
  // the tool bar of its new stage): only the right-click that raised it.
  const onContextMenu = (e: MouseEvent) => {
    if (e.defaultPrevented) return; // a note, a shape or the plot's own menu took it
    takeRequest();
    open(e);
  };
  const onStageContextMenu = (e: MouseEvent) => {
    if (!e.defaultPrevented && takeRequest()) open(e);
  };
  const menu = at && <ContextMenu x={at.x} y={at.y} items={statFigureItems(ready)} help={{ label: "figure export", query: "export figure" }} onClose={() => setAt(null)} />;
  return { onContextMenu, onStageContextMenu, menu };
}

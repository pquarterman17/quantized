// The layout's arrange commands in the Window menu and the ⌘K palette
// (WORKSPACE_LAYOUT_PLAN D4), published while the host is mounted (windows
// mode only) through the shared command registry, the useWindowCommands
// pattern. "Graph and worksheet side by side" is bound to Ctrl+Alt+D (Cmd+Option+D on
// macOS; owner decision 2026-11-24, D13): the plan's Ctrl+Shift+D is already
// Duplicate Window. The key is handled in useLayoutKeyboard.

import { useEffect } from "react";

import { useCommands, type Action } from "../../../store/commands";
import { useApp } from "../../../store/useApp";
import { arrangeBlocker, canPlotBesideData, currentFocusedPlot, dockAllWindows, floatAllWindows, plotBesideDataWindows, tileAllWindows, toggleWindow } from "../../../store/windowLayoutActions";
import { resetWindowLayout } from "../../../store/windowLayoutReset";
import { holdAnnouncement } from "./layoutAnnounce";
import { focusTitleBar } from "./useLayoutKeyboard";

/** What Plot | Data does (the toolbar tooltip and the palette description). */
export const PLOT_DATA_HINT = "Open the Data panel and share the center with the focused graph, side by side.";
/** Why Plot | Data is unavailable: nothing to put Data beside. */
export const PLOT_DATA_NO_PLOT = "No graph window is focused, so there is nothing to put the Data panel beside.";

const SOURCE = "windowLayout";

/** Cancel and Escape on the Reset question drop focus to <body> (its opener, a menu item or the palette,
 *  is gone), so a keyboard user starts again from the top (UX pass 5 m1): the focused plot window's
 *  title bar takes it, as after the confirm. Next frame: the dialog restores focus as it unmounts. */
function refocusPlot(reset: boolean): void {
  if (reset) return;
  requestAnimationFrame(() => {
    // Only a focus that was lost: a workspace replaced while asking, or a user who moved on, is left alone.
    const at = document.activeElement;
    if (at && at !== document.body && at.isConnected) return;
    const plot = currentFocusedPlot();
    if (plot) focusTitleBar(plot);
  });
}

const arrange = (how: "dock" | "float" | "tile"): Pick<Action, "disabled" | "disabledReason"> => ({
  disabled: () => arrangeBlocker(how) !== null,
  disabledReason: () => arrangeBlocker(how) ?? undefined,
});

export function layoutCommands(): Action[] {
  return [
    {
      id: "layout-dock-all",
      group: "Window",
      section: "Arrange",
      label: "Dock all",
      description: "Dock every floating window: plots in the center, Data, Style and Analysis on the right and analysis tools at the bottom.",
      ...arrange("dock"),
      run: dockAllWindows,
    },
    {
      id: "layout-float-all",
      group: "Window",
      section: "Arrange",
      label: "Float all",
      description: "Float every docked window at its own saved position.",
      ...arrange("float"),
      run: floatAllWindows,
    },
    {
      id: "layout-tile-all",
      group: "Window",
      section: "Arrange",
      label: "Tile all",
      keywords: "arrange windows grid",
      description: "Share the center between every open window as an even grid.",
      ...arrange("tile"),
      run: tileAllWindows,
    },
    {
      id: "layout-plot-data",
      group: "Window",
      section: "Arrange",
      label: "Graph and worksheet side by side",
      shortcut: "⌘⌥D",
      description: PLOT_DATA_HINT,
      keywords: "worksheet beside plot split view data next to plot",
      disabled: () => !canPlotBesideData(),
      disabledReason: PLOT_DATA_NO_PLOT,
      run: plotBesideDataWindows,
    },
    {
      id: "layout-reset",
      group: "Window",
      section: "Arrange",
      label: "Reset layout…",
      opensDialog: true,
      description: "Put every window back in its default place for this screen width and every tool window back in its own (asks first; open windows stay open).",
      keywords: "default restore windows dock arrangement",
      // The status line says "done" (a live region); the layout region stays silent, so it is said once.
      run: () => void resetWindowLayout(() => holdAnnouncement("")).then(refocusPlot),
    },
    {
      id: "layout-toggle-analysis",
      group: "Window",
      section: "Windows",
      label: "Analysis panel",
      description: "Open or close the Analysis panel: the guide and every analysis tool for the focused graph.",
      keywords: "guide technique steps tools workflow",
      checked: () => useApp.getState().windowLayout?.placements.analysis?.open === true,
      run: () => toggleWindow("analysis"),
    },
    {
      id: "layout-toggle-data",
      group: "Window",
      section: "Windows",
      label: "Data panel",
      description: "Open or close the Data panel: the worksheet of the focused graph.",
      checked: () => useApp.getState().windowLayout?.placements.data?.open === true,
      run: () => toggleWindow("data"),
    },
  ];
}

export function useLayoutCommands(): void {
  useEffect(() => {
    const { setMenuCommands } = useCommands.getState();
    setMenuCommands(SOURCE, layoutCommands());
    return () => setMenuCommands(SOURCE, []);
  }, []);
}

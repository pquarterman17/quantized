// View ▸ "Window layout" (WORKSPACE_LAYOUT_PLAN P1): the
// switch (on by default since owner decision 2026-11-26) between the classic stage and the dockable-window layout. Part of
// the full command list (appCommands.ts, loaded right after mount), not the
// startup one, so classic-layout users pay nothing at first paint for it. The same
// switch is in Preferences ▸ Interaction (overlays/WindowLayoutPref.tsx).

import type { StoreGet } from "../lib/exportActive";
import type { Action } from "../store/commands";
import { buildPopOutCommands } from "./popOutCommand";

export function buildLayoutModeCommands(s: StoreGet): Action[] {
  return [
    ...buildPopOutCommands(),
    {
      id: "window-layout-preview",
      paletteOnly: true,
      group: "View",
      section: "Panels & layout",
      label: "Window layout",
      description: "Toggle the window layout (the default), where the graph and Format are windows you can dock to an edge, the center, or float; off gives the classic stage and Format panel, and on lets you put the worksheet beside the graph.",
      keywords: "dock float tile windows panels layout classic worksheet beside plot split view arrange windows plot and data side by side",
      checked: () => s().layoutMode === "windows",
      run: () => void s().setLayoutMode(s().layoutMode === "windows" ? "classic" : "windows"),
    },
    {
      // The View ▸ Layout row: a setter, so picking the checked layout again changes nothing.
      id: "window-layout-windows",
      group: "View",
      section: "Panels & layout",
      label: "Switch to the docked-window layout",
      description: "Use the window layout, where the graph and Format are windows you can dock to an edge, the center, or float.",
      keywords: "dock float windows panels layout",
      checked: () => s().layoutMode === "windows",
      disabled: () => s().layoutMode === "windows",
      disabledReason: "The docked-window layout is already in use.",
      run: () => void s().setLayoutMode("windows"),
    },
    {
      // The way back, findable by what the user wants to do (⌘K only: the View
      // menu's checked toggle above already leaves the layout).
      id: "window-layout-classic",
      group: "View",
      section: "Panels & layout",
      label: "Switch to the classic layout",
      description: "Leave the window layout and go back to the classic stage and Format panel; the window layout is kept for next time.",
      keywords: "classic layout back leave undock windows preview",
      checked: () => s().layoutMode !== "windows",
      disabled: () => s().layoutMode !== "windows",
      disabledReason: "The classic layout is already in use.",
      run: () => void s().setLayoutMode("classic"),
    },
  ];
}

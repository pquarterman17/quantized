// View/Edit/Help-menu command registry entries (theme, density, accent,
// panel toggles, stage tab, command palette, paste, keyboard shortcuts,
// text formatting help) — split out of appCommands.ts (that module's own
// store-size ratchet, zero headroom). appCommands.ts stays the thin
// aggregator; this module owns every command whose `group` is "View",
// "Edit", or "Help" — the small app-chrome groups that don't warrant their
// own module. Behavior is unchanged — this is a verbatim move.

import { setAboutOpen } from "../store/aboutDialog";
import { useLibraryBrowser } from "../store/libraryBrowser";
import type { StoreGet } from "../lib/exportActive";
import { panelPrefsSlot, resetPanelChoices, setPanelLook } from "../lib/panelPrefs";
import { toast } from "../store/toasts";
import { inspectorShown, toggleInspector } from "../store/inspectorToggle";
import { openHelp, useHelp } from "../store/help";
import { PALETTE_LABEL, PALETTE_SHORTCUT, type Action } from "../store/commands";
import { showInteractionHints } from "../components/overlays/InteractionHints";

/** Build the View/Edit/Help-group curated palette actions against the live
 *  store handle (`useApp.getState`) — store setters are stable, so callers
 *  build once. */
export function buildUiCommands(s: StoreGet): Action[] {
  return [
    {
      id: "theme",
      group: "View",
      section: "Appearance",
      label: "Toggle theme",
      shortcut: "⌘⇧L",
      run: () => s().setTheme(s().theme === "dark" ? "light" : "dark"),
    },
    // Explicit targets (UX audit 11, N7): "dark" / "light" in the palette must set that
    // theme, never flip whichever one is showing. Palette only; View keeps Toggle theme.
    ...(["dark", "light"] as const).map((mode): Action => ({
      id: `theme-${mode}`,
      group: "View",
      section: "Appearance",
      label: `Theme: ${mode === "dark" ? "Dark" : "Light"}`,
      paletteOnly: true,
      checked: () => s().theme === mode,
      run: () => s().setTheme(mode),
    })),
    {
      id: "density",
      group: "View",
      section: "Appearance",
      label: "Cycle density",
      run: () => {
        const order = ["compact", "regular", "comfy"] as const;
        s().setDensity(order[(order.indexOf(s().density) + 1) % order.length]);
      },
    },
    {
      id: "accent",
      group: "View",
      section: "Appearance",
      label: "Cycle accent color",
      run: () => {
        const order = ["violet", "teal", "ocean", "amber", "rose"] as const;
        s().setAccent(order[(order.indexOf(s().accent) + 1) % order.length]);
      },
    },
    {
      id: "toggle-excluded-rows",
      group: "View",
      section: "Appearance",
      label: "Gray excluded rows",
      checked: () => s().excludedDisplay === "grey",
      run: () => s().setPref("excludedDisplay", s().excludedDisplay === "grey" ? "hide" : "grey"),
    },
    {
      id: "left",
      group: "View",
      label: "Library panel",
      checked: () => !s().leftCollapsed,
      shortcut: "⌘[",
      run: () => s().toggleLeft(),
    },
    {
      id: "library-browser",
      group: "View",
      label: "Library browser",
      checked: () => useLibraryBrowser.getState().open,
      run: () => useLibraryBrowser.getState().setOpen(!useLibraryBrowser.getState().open),
    },
    {
      id: "right",
      group: "View",
      label: "Format panel",
      // A docked analysis window replaces the Inspector (store/toolDock.ts).
      checked: () => inspectorShown(),
      shortcut: "⌘]",
      run: () => toggleInspector(),
    },
    {
      id: "panels-auto",
      group: "View",
      section: "Panels & layout",
      label: "Hide panels on small windows",
      // On while neither panel holds a choice of the user's: the window width and the selection decide.
      checked: () => panelPrefsSlot.load().left === "auto" && panelPrefsSlot.load().right === "auto",
      run: resetPanelChoices,
    },
    {
      id: "look-classic",
      group: "View",
      section: "Appearance",
      label: "Origin-style look",
      checked: () => panelPrefsSlot.load().look === "classic",
      run: () => setPanelLook(panelPrefsSlot.load().look === "classic" ? "quiet" : "classic"),
    },
    {
      id: "column-switcher",
      group: "View",
      section: "Panels & layout",
      label: "Column switcher…",
      disabled: () => !s().activeId,
      disabledReason: "Import or select a dataset first",
      run: () => s().setColumnSwitcherOpen(true),
    },
    {
      id: "worksheet",
      group: "View",
      label: "Show worksheet",
      checked: () => !!s().activeId && s().stageTab === "worksheet",
      disabled: () => !s().activeId,
      disabledReason: "Import or select a dataset first",
      run: () => s().setStageTab("worksheet"),
    },
    {
      id: "workflow",
      group: "View",
      section: "Panels & layout",
      label: "Show workflow",
      checked: () => !!s().activeId && (s().stageTab === "technique" || s().stageTab === "analysis"),
      disabled: () => !s().activeId,
      disabledReason: "Import or select a dataset first",
      run: () => s().setStageTab("technique"),
    },
    // GUI_INTERACTION #10: restores every open-or-ever-opened floating
    // ToolWindow (curve fit, peaks, baseline, …) to its own default
    // position/size, uncollapsed — the recovery path for a window dragged
    // off-screen or left collapsed/tiny after a monitor change.
    {
      id: "reset-tool-windows",
      group: "View",
      section: "Panels & layout",
      label: "Reset window positions",
      run: () => s().resetToolWindowPositions(),
    },
    {
      id: "plot",
      group: "View",
      label: "Show plot",
      checked: () => !!s().activeId && s().stageTab === "plot",
      disabled: () => !s().activeId,
      disabledReason: "Import or select a dataset first",
      run: () => s().setStageTab("plot"),
    },
    // ── Edit ──
    {
      id: "palette",
      group: "Edit",
      label: PALETTE_LABEL,
      shortcut: PALETTE_SHORTCUT,
      paletteOnly: true, // the search box and the chord are the way in
      run: () => s().setCmdk(true),
    },
    {
      id: "paste-data",
      group: "Edit",
      label: "Paste",
      shortcut: "⌘V",
      run: () => void s().pasteDataFromClipboard(),
    },
    {
      id: "help",
      group: "Help",
      label: "Help",
      shortcut: "F1",
      // Standalone store (store/help) — imported directly like toasts, not a
      // useApp flag (see store/help for why).
      run: () => openHelp("search"),
    },
    {
      id: "shortcuts",
      group: "Help",
      label: "Keyboard shortcuts",
      shortcut: "?",
      run: () => s().setShortcutsOpen(true),
    },
    // GOTO #11: the rich-text label micro-syntax reference (Help menu + ⌘K).
    { id: "text-format-help", group: "Help", label: "Text formatting", run: () => s().setTextFormatHelpOpen(true) },
    // P3.4: "copyable diagnostic bundle excludes raw/private data by default".
    // Shape and settings only — see lib/diagnostics.ts for what is withheld
    // and why, and diagnostics.test.ts for the redaction guarantee.
    {
      id: "copy-diagnostics",
      group: "Help",
      label: "Copy diagnostics",
      // Body lazy (commands/copyDiagnostics.ts): it only runs after a pick. A
      // chunk that will not load (a 404 after a deploy, an offline desktop
      // shell) says so instead of becoming an unhandled rejection.
      run: () => {
        void import("./copyDiagnostics")
          .then((m) => m.copyDiagnostics(s))
          .catch((reason: unknown) => {
            const why = reason instanceof Error ? reason.message : String(reason);
            s().setStatus(`could not produce diagnostics: ${why}`, "danger");
            toast("could not produce diagnostics", "danger");
          });
      },
    },
    { id: "about", group: "Help", label: "About Quantized", run: () => setAboutOpen(true) },
    {
      id: "what-is-this",
      group: "Help",
      label: "What is this?",
      run: () => useHelp.getState().toggleWhatIsThis(),
    },
    {
      id: "interaction-hints",
      group: "Help",
      label: "Show interaction hints",
      run: showInteractionHints,
    },
  ];
}

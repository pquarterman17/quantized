// The curated command registry — every File/Edit/View/Data/Analyze/Plot/Help
// action consumed by the MenuBar and the ⌘K palette. Extracted VERBATIM from
// App.tsx (MAIN_PLAN #1, component-ceiling ratchet): App builds the list once
// (store setters are stable) and hands it to both surfaces; dynamically
// published commands (e.g. windows/useWindowCommands) still go through
// store/commands, never this list. Tests that assert "command X is
// registered" scan the owning commands/*.ts module's source (see
// TextFormatHelp.test.tsx).
//
// This module itself is just the thin aggregator (MAIN_PLAN #1 follow-up,
// 2026-07-17): the per-domain command lists live in commands/*.ts, split
// out when this file hit its store-size ratchet pin (architecture.test.ts's
// STORE_PINS) with zero headroom left for upcoming features. Composing them
// here keeps every existing import path (`buildAppActions` from
// "./appCommands") unchanged.

import { buildAnalysisCommands } from "./commands/analysisCommands";
import { withCommandDocs } from "./commands/commandDocs";
import { buildDataCommands } from "./commands/dataCommands";
import { buildDiscoveryCommands } from "./commands/discoveryCommands";
import { buildEditClipboardCommands } from "./commands/editClipboardCommands";
import { buildEditDataExtras } from "./commands/editDataExtras";
import { withMenuAvailability } from "./commands/menuAvailability";
import { withMenuState } from "./commands/menuState";
import { buildFileCommands } from "./commands/fileCommands";
import { buildLayoutModeCommands } from "./commands/layoutModeCommands";
import { buildPopOutCommands } from "./commands/popOutCommand";
import { menuOnlyCommands } from "./commands/menuOnlyCommands";
import { buildPlotCommands } from "./commands/plotCommands";
import { buildUiCommands } from "./commands/uiCommands";
import { withAnalysisRequirements } from "./lib/analysisRequirements";
import type { StoreGet } from "./lib/exportActive";
import type { Action } from "./store/commands";

/** Build the curated palette actions against the live store handle
 *  (`useApp.getState`) — store setters are stable, so callers build once.
 *  The core commands' descriptions and keywords are merged in here
 *  (commands/commandDocs.ts — kept out of the startup chunk). */
export function buildAppActions(s: StoreGet): Action[] {
  return withMenuState(withMenuAvailability(withCommandDocs([
    ...buildFileCommands(s),
    ...buildUiCommands(s),
    ...buildLayoutModeCommands(s),
    ...buildPopOutCommands(),
    ...withAnalysisRequirements(buildAnalysisCommands(s), () => {
      const { datasets, activeId } = s();
      return { datasets, dataset: datasets.find((d) => d.id === activeId) };
    }),
    ...buildDataCommands(s),
    ...buildPlotCommands(s),
    ...menuOnlyCommands, // Insert measures and Plot > Browse: menu-only, so not in the first-paint core list
    ...buildDiscoveryCommands(s),
    ...buildEditClipboardCommands(s),
    ...buildEditDataExtras(s),
  ]), s), s);
}

// The allowlist of `localStorage` slots the diagnostics bundle may name.
//
// WHY AN ALLOWLIST AND NOT A PREFIX MATCH. `store/diagnostics.ts` used to
// report every `qz.`-prefixed key verbatim, on the reasoning that the app owns
// that namespace so the names are its own. That holds only while every key is
// a fixed literal — which is true today (the ratchet in `architecture.test.ts`
// proves it) but is not a property the namespace itself guarantees. The moment
// a feature persists per-object state under a composed key — `qz.figure.<user
// title>`, `qz.project.<path>` — the KEY becomes user content, and a bundle
// whose whole promise is "shape, never content" starts shipping unpublished
// sample names in its most innocuous-looking section. Naming the safe slots
// explicitly makes that impossible by construction rather than by convention.
//
// Unknown slots are not dropped: `collectDiagnostics` aggregates them into a
// count and a byte total, so the section still answers the question it exists
// to answer ("what is filling my quota?") without ever printing a name it has
// not vetted.
//
// KEEPING THIS HONEST. This list duplicates key constants that live next to
// the code using them, which is deliberate — those modules stay readable on
// their own, and the registry-plus-ratchet pairing is the same idiom as
// `channelRemap`'s field registries. `architecture.test.ts` fails the build
// when a `"qz.…"` literal appears in `src/` without a matching entry here, so
// the duplication cannot drift silently: adding a slot is a two-line change
// with a red build in between, and forgetting the entry is loud rather than a
// quiet new field in a shared report.

/** Every `localStorage` slot this app writes, as of the ratchet's last run.
 *  Sorted to match the report's own ordering, and to keep diffs minimal. */
export const KNOWN_STORAGE_KEYS: readonly string[] = [
  "qz.analysis-center.v1",
  "qz.analysisTemplates",
  "qz.autosave",
  "qz.autosave.pendingRecovery", // the unanswered-recovery marker (lib/autosave.ts)
  "qz.autosave.stash", // the synchronous on-hide autosave generation (lib/autosaveCore.ts)
  "qz.calcHistory",
  "qz.customFitModels",
  "qz.defaultGraphTemplate",
  "qz.quickExport",
  "qz.exportPrefs", // reserved: PREFS_AUDIT lane 2, default export format / DPI (lib/exportPrefs.ts)
  "qz.fitModels.recent",
  "qz.fitPrefs", // Preferences ▸ Fitting: max bootstrap replicates (lib/fitPrefs.ts)
  "qz.graphTemplates",
  "qz.inspectorCards.v1",
  "qz.interactionHints.seen",
  "qz.interactionPrefs",
  "qz.libraryTreePreviewIds",
  "qz.libraryViewPrefs",
  "qz.map3dPanel", // the Map toolbar 3-D panel open/closed (lib/map3dPanelPrefs.ts)
  "qz.menuRecents", // command ids last used from each menu (lib/menuRecents.ts)
  "qz.reflErrors", // which standard errors the reflectivity workspace shows: scaled or as refl1d (store/reflWsView.ts)
  "qz.reflMagUnit", // the unit the reflectometry workspace shows a magnetic SLD in (store/reflWsView.ts)
  "qz.numberPrefs", // reserved: PREFS_AUDIT lane 3, numbers / locale (lib/locale.ts)
  "qz.paletteUsage",
  "qz.panelPrefs", // the Library / Inspector dock-or-strip choice and the interface look (lib/panelPrefs.ts)
  "qz.peak-components.v1", // the Peaks "Show peak components" option (store/peakComponentsPref.ts)
  "qz.peak-ka2.v1", // the Peaks "Fit Kα1/Kα2 doublets" option (store/peakKa2Pref.ts)
  "qz.peak-bg-auto.v1", // the Peaks "Choose background degree from the data" option (store/peakBgPref.ts)
  "qz.peak-weight.v1", // the Peaks "Weight by counting statistics" option (store/peakWeightPref.ts)
  "qz.peakRecipes",
  "qz.plotPerfPrefs",
  "qz.plotRecipes",
  "qz.myCurveLists", // the curve lists dialog's "my list" (lib/myCurveLists.ts); colours, dashes and symbol names only
  "qz.plotStylePrefs", // reserved: PREFS_AUDIT lane 2, plot style defaults (lib/plotStylePrefs.ts)
  "qz.prefs",
  "qz.presetLastUsed", // per-tool last-run settings (lib/presetLastUsed.ts)
  "qz.presets", // named tool presets, user level (lib/presets.ts)
  "qz.prefsDialog", // the Preferences dialog's last tab (browser-local, not synced)
  "qz.recent",
  "qz.recipeIndex",
  "qz.reflWsLayout", // the reflectometry workspace's tab, left width and folding (store/reflWsLayout.ts); numbers and one word
  "qz.lock.page", // sessionStorage: this tab's earlier lock ids (lib/deadPageLock.ts); random ids
  "qz.presence.page", // sessionStorage: this tab's last page id (lib/tabs.ts); a random id
  "qz.recentProjects",
  "qz.session.active",
  "qz.toolbarPrefs",
  "qz.toolDock", // analysis windows the user floated instead of docking (store/toolDock.ts)
  "qz.windowLayout", // the per-user last window-layout shape (lib/windowLayout/template.ts)
  "qz.popoutPrefs", // Preferences ▸ Interaction: reopen pop-out windows in place (lib/popoutPlace.ts)
  "qz.windowPlaces.v1", // where each pop-out window last stood (lib/popoutPlace.ts)
  "qz.workflowPrefs", // Preferences ▸ General: workflow, safety, startup (lib/workflowPrefs.ts)
  "qz.workingPaths",
] as const;

const KNOWN = new Set(KNOWN_STORAGE_KEYS);

/** True when `key` is a vetted slot whose NAME is safe to print. */
export function isKnownStorageKey(key: string): boolean {
  return KNOWN.has(key);
}

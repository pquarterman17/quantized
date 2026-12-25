// File-menu command registry entries (import/export/workspace/preferences) —
// split out of appCommands.ts (that module's own store-size ratchet,
// architecture.test.ts's STORE_PINS, had zero headroom). appCommands.ts
// stays the thin aggregator. It owns file/workspace commands plus figure
// build/export entries that are intentionally filed under Plot.

import { openImportWithOptions } from "../lib/importWithOptions";
import { originComAvailable } from "../lib/originAvailability";
import { exportConsolidated, exportHdf5, exportOrigin, exportXrdCsv, originComStatus, sendToOrigin } from "../lib/api";
import { makeDemoDataset } from "../lib/demo";
import { hasDesktopShell } from "../lib/desktopBridge";
import type { StoreGet } from "../lib/exportActive";
import { chooseImportSources, runImportEntry } from "../lib/importEntry";
import { rejectIfImportRunning } from "../lib/importRunningGuard";
import { openFilePicker } from "../lib/openFilePicker";
import { openWorkspaceCommand } from "../lib/openWorkspaceCommand";
import type { Action } from "../store/commands";
import { nextDatasetId } from "../store/useApp";

// P3.4 slice 1, 2026-07-26 audit gap #1: the double-import guard. The real
// chokepoint lives in store/importDatasets.ts's `runImport` (covers ⌘O, the
// Library toolbar button, drag-drop, and Recent-files — every entry point
// that calls importFiles/importPaths, however it got there). These two
// commands get an EXTRA pre-flight check so clicking "Import…" while a batch
// runs doesn't even pop a file dialog first; "import-append" additionally
// needs the guard applied here because `importFilesAppended` lives in
// store/importAppend.ts, outside the guarded runImport path (see
// importDatasets.ts's own comment on the same guard).
// `runLazy` / `onLoadFailure` moved to lib/runLazy.ts (P3.4 residual,
// 2026-09-29) once components and App.tsx needed them too; re-exported here
// so the command modules and fileCommands.test.ts keep their import path.
import { onLoadFailure, runLazy } from "../lib/runLazy";
import { openAnimationExport } from "../store/animationExportOpen";
export { onLoadFailure, runLazy };

/** The Plot menu's figure export and preview entries: their opener (lib/exportFigureView.ts)
 *  loads on the first pick (bundle diet slice 32), the `runLazy` + `.then(act, onLoadFailure)` shape.
 */
let lastFigureView: Promise<void> = Promise.resolve();
const figureView = (act: (m: typeof import("../lib/exportFigureView")) => unknown): void => {
  // `run` stays void: a returned promise would make runAction register a second, generic pending op.
  lastFigureView = runLazy("Loading figure export…", () => import("../lib/exportFigureView")).then(act, onLoadFailure).then(() => undefined);
};
/** Test seam: settles when the most recent figure export/preview opener has run (tests await it instead of polling). */
export const figureViewSettled = (): Promise<void> => lastFigureView;

let demoCounter = 0;

// replaceWorkspace/replaceWorkspaceSafely/hasWorkspaceContent/
// replaceConfirmMessage — the "open workspace" replace-and-confirm helpers
// shared by both open commands below — live in lib/openWorkspaceReplace.ts
// (this module's own size ratchet, RSM_CUTS_PLAN #20's general ceiling).
// Bundle diet slice 17: that half loads once a picked `.dwk` has parsed; the
// confirm-and-replace bodies now sit beside it in commands/fileCommandsLazy.ts.
// `openWorkspaceCommand` chains the returned promise, so a load failure lands
// in the same "<verb> failed: …" status a parse failure does, before anything
// is replaced, appended or asked.
// `openWorkspaceCommand` itself — the shared pick/native-open + parse flow
// both "open-workspace"/"open-workspace-safe" and "append-workspace" call
// below — lives in lib/openWorkspaceCommand.ts for the identical reason
// (P1.1 C3's native-open wiring pushed this module over the ceiling; see
// that file's header for the extraction note).
const lazyHalf = () => import("./fileCommandsLazy");
const endProject = (label: "new project" | "close project") => void lazyHalf().then((m) => m.closeProject(label), onLoadFailure);

/** Build the File-group curated palette actions against the live store
 *  handle (`useApp.getState`) — store setters are stable, so callers build
 *  once. */
export function buildFileCommands(s: StoreGet): Action[] {
  return [
    {
      id: "new-workbook",
      group: "File",
      label: "New workbook",
      shortcut: "⌘N",
      run: () => void runLazy("Opening a new workbook…", () => import("../store/newWorkbook")).then((m) => m.newWorkbook(), onLoadFailure),
    },
    {
      id: "import",
      group: "File",
      label: "Import data…",
      shortcut: "⌘O",
      run: () => {
        void runImportEntry(s());
      },
    },
    {
      id: "import-sheets",
      group: "File",
      label: "Import as sheets of one workbook…",
      run: () => {
        if (rejectIfImportRunning()) return;
        // The same chooser as "Import data…": native dialog on desktop, IMPORT_ACCEPT in a browser.
        void chooseImportSources((pick) => runLazy("Loading import…", () => import("./importAsSheets")).then((m) => m.runImportAsSheets(s, pick), onLoadFailure));
      },
    },
    {
      id: "import-append",
      group: "File",
      label: "Import & append as one dataset…",
      run: () => {
        if (rejectIfImportRunning()) return;
        // importFilesAppended (store/importAppend.ts) does not take the guard
        // itself, so runImportAppend (fileCommandsLazy.ts, bundle ratchet)
        // ignores an empty pick, re-checks the guard, sets/clears the busy
        // state around it, and owns the StatusBar op with Cancel + progress.
        void chooseImportSources((pick) => runLazy("Loading import…", () => import("./fileCommandsLazy")).then((m) => m.runImportAppend(s, pick), onLoadFailure));
      },
    },
    {
      id: "import-wizard",
      group: "File",
      label: "Import with options…",
      run: () => openImportWithOptions(),
    },
    {
      id: "import-origin-template",
      group: "File",
      label: "Import Origin template…",
      // The picker opens in the click's own task; the upload client loads
      // once files are picked (bundle diet slice 21). A cancel loads nothing.
      run: () =>
        openFilePicker((files) => {
          if (files.length === 0) return;
          // The template store (lib/figuredoc) loads with the importer, not at startup.
          void runLazy("Loading template import…", () => Promise.all([import("../lib/originTemplate"), import("../lib/figuredoc")]))
            .then(([m, store]) => m.importOriginTemplateFiles(files, { load: store.loadGraphTemplates, save: store.saveGraphTemplate }), onLoadFailure);
        }, ".otp,.otpu"),
    },
    {
      id: "demo",
      paletteOnly: true,
      group: "File",
      label: "Add demo dataset",
      run: () =>
        s().addDataset({
          id: nextDatasetId(),
          name: `demo-${++demoCounter}.dat`,
          data: makeDemoDataset(),
        }),
    },
    {
      id: "load-sample",
      paletteOnly: true,
      group: "File",
      label: "Load sample dataset",
      // Body lazy (commands/fileCommandsLazy.ts): it only runs after a pick.
      run: () => void runLazy("Loading sample dataset…", () => import("./fileCommandsLazy")).then((m) => m.runLoadSample(s), onLoadFailure),
    },
    {
      id: "save-workspace",
      group: "File",
      label: "Save as…",
      shortcut: "⌘⇧S",
      // Resolving pending lazy books (#38) before serializing lives in the
      // store (saveWorkspaceToFile) — not here, so this stays a thin command
      // like every other one in this list. Always prompts (native Save As
      // dialog, or a browser download) — never reuses a known project path.
      // P1.2 originally renamed this to "...as (.dwk)…" to disambiguate from
      // a sibling quick-save command (⌘S); that command was later removed
      // for bundle-size reasons (AppOverlays.tsx's eager budget), leaving
      // the "as" with nothing left to disambiguate FROM — reverted back to
      // the original label, which is also the exact-text locator
      // e2e/specs/quick-figure-lifecycle.spec.ts drives to trigger a real
      // browser download (pinned by commands/fileCommands.test.ts).
      run: () => s().saveWorkspaceToFile(),
    },
    {
      id: "pack-project",
      group: "File",
      label: "Pack project…",
      hidden: () => !hasDesktopShell(),
      disabled: () => !hasDesktopShell(),
      disabledReason: "Pack project needs the desktop app: a browser tab cannot choose a destination folder.",
      // Body lives in lazily-imported commands/packProjectCommands.ts (that
      // module's own doc comment) — keeps the desktop-shell check,
      // usePackProjectPanel, and store/packProject.ts off the eager bundle.
      run: () => import("./packProjectCommands").then((m) => m.runPackProject()),
    },
    // The project's own notes and comment (lib/projectNotes.ts); the bodies load on the click.
    { id: "new-note", group: "File", label: "New note", run: () => import("./projectNoteCommands").then((m) => m.newNoteCommand()) },
    { id: "project-properties", group: "File", label: "Project properties…", run: () => import("./projectNoteCommands").then((m) => m.projectPropertiesCommand()) },
    {
      id: "quick-convert",
      group: "File",
      label: "Convert files…",
      run: () => import("./quickConvertCommand").then((m) => m.runQuickConvert()),
    },
    { id: "new-project", group: "File", label: "New project", run: () => endProject("new project") },
    { id: "close-project", group: "File", label: "Close project", run: () => endProject("close project") },
    {
      id: "open-workspace",
      group: "File",
      label: "Open project…",
      // `loadWorkspace` REPLACES the entire library — confirm + undo-record
      // here (not inside `loadWorkspace`, which also has two legitimate
      // non-interactive callers: `clearAll`, and the startup autosave
      // restore, which must never prompt). P3.4 slice 4: `replaceWorkspace`
      // stages every restored window except the active/linked ones behind a
      // placeholder until its drain turn, instead of mounting all at once.
      run: openWorkspaceCommand(s, "open", (ws, native, ok) => lazyHalf().then((m) => m.confirmReplaceWorkspace(s, ws, native, ok)), {}),
    },
    {
      id: "open-workspace-safe",
      group: "File",
      label: "Open without window layout…",
      // Same replace-and-confirm flow as "open-workspace" above, via
      // replaceWorkspaceSafely (skipLayout: true).
      run: openWorkspaceCommand(s, "open", (ws, native, ok) => lazyHalf().then((m) => m.confirmReplaceWorkspaceSafely(s, ws, native, ok)), { skipsLayout: true }),
    },
    {
      id: "append-workspace",
      group: "File",
      label: "Append project…",
      // P3.4 slice 4: no stageWorkspaceRestore call here — appendWorkspace
      // only merges `datasets` (store/useApp.ts), never `plotWindows`, so an
      // append can't trigger the multi-window mount storm loadWorkspace can.
      //
      // DEFECT A fix (2026-08-21): append never gates on a confirm (unlike
      // open/open-safe — see the comment on that guard above), so recording
      // the Recent Projects entry right here, at the actual merge, can never
      // over-record; it just can't share openWorkspaceReplace.ts's
      // `replaceWorkspace` chokepoint (append doesn't call it) so it gets
      // its own push at its own commit point instead.
      run: openWorkspaceCommand(s, "append", (ws, native) => lazyHalf().then((m) => m.appendLoadedWorkspace(s, ws, native))),
    },
    {
      id: "clear-autosave",
      group: "File",
      label: "Delete recovery copy…",
      run: () => void runLazy("Loading autosave tools…", () => import("./fileCommandsLazy")).then((m) => m.runClearAutosave(s), onLoadFailure),
    },
    {
      id: "remove-all",
      group: "File",
      label: "Delete all…",
      danger: true,
      // Body lives in lazily-imported commands/fileCommandsLazy.ts (bundle-
      // size ratchet); the import-running refusal stays here so it is instant.
      run: () => {
        if (rejectIfImportRunning()) return;
        void runLazy("Loading Delete all…", () => import("./fileCommandsLazy"))
          .then((m) => m.runRemoveAll(s), onLoadFailure);
      },
    },
    {
      id: "export-csv",
      group: "File",
      label: "Export XRD CSV",
      // Body lives in lazily-imported commands/fileCommandsLazy.ts (bundle-
      // size ratchet — P3.4 safe-cancel-for-export pushed lib/exportActive.ts
      // itself out of the eager path; see that file's own doc comment).
      // `void`-prefixed: exportActive registers its OWN cancellable pendingOp
      // now, so letting runAction's generic wrap ALSO register this promise
      // under the action's label would show two competing busy entries.
      // runLazy (F5) — see that function's own doc — covers the import step
      // itself, which sits outside exportActive's own error handling.
      run: () =>
        // TWO-argument `.then` throughout: a throw from the loaded handler is
        // deliberately NOT swallowed here — see `onLoadFailure`.
        void runLazy("Loading CSV export…", () => import("./fileCommandsLazy"))
          .then((m) => m.runExportXrdCsv(s, exportXrdCsv), onLoadFailure),
    },
    {
      id: "export-hdf5",
      group: "File",
      label: "Export HDF5",
      // Body lives in lazily-imported commands/fileCommandsLazy.ts — see
      // "export-csv" above (same `void`-prefix + runLazy reasoning).
      run: () =>
        void runLazy("Loading HDF5 export…", () => import("./fileCommandsLazy"))
          .then((m) => m.runExportHdf5(s, exportHdf5), onLoadFailure),
    },
    {
      id: "figure-builder",
      paletteOnly: true,
      group: "Plot",
      section: "Export",
      label: "Publication preview…",
      // Legacy names stay searchable — the F0.1 rename must not orphan
      // "figure builder" muscle memory in the palette or Help.
      run: () => figureView((m) => m.runPublicationPreview(s)),
    },
    {
      id: "figure-page",
      group: "Plot",
      section: "Export",
      label: "Multi-panel figure…",
      // Legacy names stay searchable — the F0.4 rename must not orphan
      // "figure page" muscle memory in the palette or Help.
      run: () => s().setFigurePageOpen(true),
    },
    {
      id: "export-figure",
      group: "Plot",
      section: "Export",
      label: "Export figure…",
      run: () => figureView((m) => m.runExportFigureView(s)),
    },
    {
      // Owner decision 2026-11-25: Export animation lives under File > Export beside the other
      // figure exports. Same window as the Recipe library button (store/animationExportOpen.ts).
      id: "export-animation",
      group: "Plot",
      section: "Export",
      label: "Export animation…",
      run: () => void openAnimationExport(),
    },
    {
      id: "export-figure-quick",
      paletteOnly: true,
      group: "Plot",
      section: "Export",
      label: "Quick export figure…",
      // The pre-UX-H dialog, kept as the power-user path (no preview).
      run: () => figureView((m) => m.runQuickExport(s)),
    },
    {
      id: "export-origin",
      group: "File",
      label: "Export Origin script (.ogs)",
      // Body lives in lazily-imported commands/fileCommandsLazy.ts (bundle-
      // size ratchet — see that file's own doc comment on WHY the api.ts
      // calls stay imported here, eagerly, and are passed in as arguments
      // rather than re-imported by the lazy module). `void`-prefixed since
      // P3.4: runExportOrigin routes through exportActive, which now
      // registers its own cancellable pendingOp — see "export-csv" above.
      // runLazy (F5) — see that function's own doc.
      run: () =>
        void runLazy("Loading Origin export…", () => import("./fileCommandsLazy"))
          .then((m) => m.runExportOrigin(s, exportOrigin), onLoadFailure),
    },
    {
      id: "export-origin-project",
      group: "File",
      label: "Export Origin project (.opj)",
      // Lazy body + client (commands/originProjectExport.ts); it registers its
      // own cancellable op, hence `void` like "export-consolidated".
      run: () =>
        void runLazy("Loading Origin project export…", () => import("./originProjectExport"))
          .then((m) => m.runExportOriginProject(s), onLoadFailure),
    },
    {
      id: "send-to-origin",
      group: "File",
      label: "Send to Origin…",
      hidden: () => !originComAvailable(),
      // Body lives in lazily-imported commands/fileCommandsLazy.ts (bundle-
      // size ratchet — see that file's own doc comment): a Windows-only,
      // feature-flagged COM path most sessions never touch has no business
      // sitting in the eager entry chunk.
      run: () => import("./fileCommandsLazy").then((m) => m.runSendToOrigin(s, originComStatus, sendToOrigin)),
    },
    {
      id: "export-worksheet",
      group: "File",
      label: "Export worksheet…",
      // Lazy body (bundle ratchet): commands/worksheetExport.ts.
      run: () => void runLazy("Loading export…", () => import("./worksheetExport")).then((m) => m.runExportWorksheet(s), onLoadFailure),
    },
    {
      id: "export-consolidated",
      group: "File",
      label: "Export consolidated CSV",
      // Body lives in lazily-imported commands/fileCommandsLazy.ts (bundle-
      // size ratchet — see that file's own doc comment). `void` + runLazy as
      // "export-csv" above: the body registers its own cancellable op (P3.4).
      run: () =>
        void runLazy("Loading consolidated export…", () => import("./fileCommandsLazy"))
          .then((m) => m.runExportConsolidated(s, exportConsolidated), onLoadFailure),
    },
    {
      id: "preferences",
      group: "File",
      label: "Preferences…",
      shortcut: "⌘,",
      run: () => s().setPrefsOpen(true),
    },
    {
      id: "export-page",
      group: "File",
      label: "Export imported Origin page…",
      // Body lives in lazily-imported lib/exportPageCommand.ts (bundle-size
      // ratchet — P3.4 safe-cancel-for-export's own pendingOps/AbortController
      // wiring pushed this off fileCommands.ts's eager import list; see that
      // file's own header). `void`-prefixed like every other export body in
      // this file that registers its OWN pendingOps entry (exportActive.ts's
      // callers do the same) — the command body now provides its own
      // cancellable "Exporting page…" op directly, so letting runAction's
      // generic wrap ALSO register this promise under the action's label
      // would show two competing busy entries for one export. runLazy (F5)
      // — see that function's own doc.
      run: () =>
        void runLazy("Loading page export…", () => import("../lib/exportPageCommand"))
          .then((m) => m.runExportSpatialPageCommand(s), onLoadFailure),
    },
  ];
}

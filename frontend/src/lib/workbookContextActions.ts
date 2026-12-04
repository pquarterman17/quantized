// The workbook context-menu registry (LIBRARY_WORKBOOK_UX_PLAN PR C, L0.36).
// A sibling of contextActions.ts (near its 500-line ceiling) rather than
// another block inside it — same "registry array + a builder splices the
// dynamic per-folder Move-to list in" shape as the dataset/folder registries,
// just in its own file. Disabled items carry a `disabledReason` (L0.36:
// "disable ... with a short reason rather than removing them
// unpredictably") — `contextActions.ts`'s `actionMenuItem` renders that as
// the item's tooltip.
//
// L0.36's full command set is: Open, Browse, Quick Plot/Configure Quick
// Plot, Quick Plot With..., Reimport, Copy, Paste, Duplicate, Rename, Move,
// Reveal Source, Properties, Delete. This PR ships only what has a settled
// contract today (Open/Rename/Move/Reveal Source/Delete) plus disabled
// placeholders for the three features named by a later PR (Quick
// Plot/Browse/Properties) so the command stays discoverable without
// pretending it works. Copy/Paste/Duplicate/Quick Plot With... have
// no contract yet and are simply absent rather than disabled-guessed.
//
// L0.33 (PR M, store/reimportAll.ts): "Reimport" is now TWO commands, not
// one — "Reimport All" (all-or-nothing across every member worksheet's
// source) and "Reimport Available Sources" (an explicit, separately-labeled
// partial update). Both stage every member through the SAME two-phase
// pipeline; only the commit mode differs. Neither is a fallback the other
// silently degrades to — see store/reimportAll.ts's module doc.

import { openLibraryNode } from "../components/Library/libraryOpen";
import type { ContextAction } from "./contextActions";
import { computeDependencyImpact, formatDependencyImpact, hasDependencyImpact } from "./dependencyImpact";
import { collapsedSheetOf, type LibraryNode } from "./libraryHierarchy";
import { pickConfigureQuickPlotWorksheet, pickQuickPlotWorksheet, quickPlotWorkbookGate } from "./quickPlotWorkbook";
import { toast } from "../store/toasts";
import { useApp } from "../store/useApp";
import { openQuickPlotWith, openQuickPlotWithForWorkbook } from "../store/quickPlotWithDialog";
import { runQuickPlot } from "../store/quickPlotRun";
import { openCombineDialog } from "../store/combineDialog";
import { workbookDeleteBlockers } from "../store/workbookActions";
import { shortNameOf, suggestShortName } from "./bookShortName";
import { askParams } from "../components/overlays/ParamDialog";
import { isOriginBookDataset } from "./grouping";
import { runLazy } from "./runLazy";
import { workbookProperties } from "./workbookProperties";
import { useWorkbookPropertiesDialog } from "../store/workbookPropertiesDialog";

export interface WorkbookActionTarget {
  node: Extract<LibraryNode, { kind: "workbook" }>;
  /** Local UI: open this row's own inline rename input. */
  onRename: () => void;
  /** Tile workspace only: browse this workbook without activating a child. */
  onBrowse?: () => void;
  /** Tile workspace only: open and reveal the Stage result. */
  onOpen?: () => void;
  /** Tile workspace only: close the workspace and return to the Stage after
   *  an action whose visible result is a plot (Quick Plot) -- the SAME
   *  contract as DatasetActionTarget.onStageOpen (contextActions.ts): the
   *  action already performed its own open, this only returns the view. */
  onStageOpen?: () => void;
}

const memberCount = (t: WorkbookActionTarget): number =>
  t.node.children.filter((c) => c.kind === "worksheet").length;

const memberIds = (t: WorkbookActionTarget): string[] =>
  t.node.children.filter((c) => c.kind === "worksheet").map((c) => c.entity.id);

// Coordinator review F1: `stageReimportAll` reports whether it actually
// survived (its own generation wasn't superseded by the time it resolved)
// — a chained `commitReimportAll` MUST be skipped when it didn't, or a
// stale gesture can commit against a completely unrelated, newer gesture's
// staged rows (store/reimportAll.ts's own doc). Both menu commands below
// share this one chain rather than each hand-rolling it.
async function runReimportAllChain(ids: string[], mode: "all" | "available"): Promise<void> {
  const survived = await useApp.getState().stageReimportAll(ids);
  if (!survived) return;
  await useApp.getState().commitReimportAll(mode);
}

export const workbookCoreActions: ContextAction<WorkbookActionTarget>[] = [
  { id: "workbook.open", label: "Open", run: (t) => t.onOpen ? t.onOpen() : openLibraryNode(t.node) },
  {
    id: "workbook.quickPlot",
    label: "Quick Plot",
    enabled: (t) =>
      quickPlotWorkbookGate(t.node.children, useApp.getState().workbookLastChild, t.node.entity.id).enabled,
    disabledReason: (t) =>
      quickPlotWorkbookGate(t.node.children, useApp.getState().workbookLastChild, t.node.entity.id).reason,
    run: (t) => {
      const picked = pickQuickPlotWorksheet(t.node.children, useApp.getState().workbookLastChild, t.node.entity.id);
      if (!picked) return; // fail-closed: the menu already disables this when nothing qualifies
      // runQuickPlot calls back only on success (fix #6) -- a
      // fail-closed refusal has no plot to return the Stage to.
      runQuickPlot(picked.id, t.onStageOpen);
    },
  },
  {
    id: "workbook.configureQuickPlot",
    label: "Configure Quick Plot…",
    enabled: (t) => t.node.children.some((child) => child.kind === "worksheet"),
    disabledReason: () => "this workbook has no worksheets",
    run: (t) => {
      const s = useApp.getState();
      const worksheet = pickConfigureQuickPlotWorksheet(t.node.children, s.workbookLastChild, t.node.entity.id);
      if (worksheet) s.openQuickFigureBuilder(worksheet.id);
    },
  },
  {
    id: "workbook.quickPlotWith",
    label: "Quick Plot With…",
    // L0.37: hidden until a template exists AND either this workbook has a
    // worksheet to target OR it has its OWN workbook-scoped templates
    // (review-round P2b: a memberless-but-alive workbook must not lose the
    // manage affordance for templates scoped to it — mirrors
    // dataset.quickPlotWith's hidden gate for the worksheet-present case).
    hidden: (t) => {
      const s = useApp.getState();
      if (s.quickPlotTemplates.length === 0) return true;
      if (t.node.children.some((child) => child.kind === "worksheet")) return false;
      return !s.quickPlotTemplates.some(
        (tpl) => tpl.scope.kind === "workbook" && tpl.scope.workbookId === t.node.entity.id,
      );
    },
    run: (t) => {
      const s = useApp.getState();
      const worksheet = pickConfigureQuickPlotWorksheet(t.node.children, s.workbookLastChild, t.node.entity.id);
      if (worksheet) openQuickPlotWith(worksheet.id);
      else openQuickPlotWithForWorkbook(t.node.entity.id);
    },
  },
  // L0.33: stage every member's source, then commit only when EVERY one
  // staged cleanly — refuses with zero mutation and a per-source problem
  // report otherwise (store/reimportAll.ts's module doc).
  {
    id: "workbook.reimportAll",
    label: "Re-import all",
    enabled: (t) => memberCount(t) > 0,
    disabledReason: () => "this workbook has no worksheets",
    run: (t) => void runReimportAllChain(memberIds(t), "all"),
  },
  // L0.33: the separate, explicitly-labeled partial-update action — stages
  // the SAME way, but commits exactly the subset that staged cleanly rather
  // than refusing outright. Never invoked automatically by "Reimport All"'s
  // own refusal path; only ever this menu item's own click.
  {
    id: "workbook.reimportAvailable",
    label: "Re-import available sources",
    enabled: (t) => memberCount(t) > 0,
    disabledReason: () => "this workbook has no worksheets",
    run: (t) => void runReimportAllChain(memberIds(t), "available"),
  },
  {
    id: "workbook.browse",
    label: "Browse",
    enabled: (t) => t.onBrowse != null,
    disabledReason: () => "available in Tiles view",
    run: (t) => t.onBrowse?.(),
  },
  { id: "workbook.rename", label: "Rename…", run: (t) => t.onRename() },
  // Plan item 61 (W35): the book's short name, an identifier unique in the project (lib/bookShortName.ts); the name above is the long one.
  {
    id: "workbook.shortName",
    label: "Short name…",
    run: (t) => void (async () => {
      const wb = t.node.entity;
      const { workbooks } = useApp.getState();
      const p = await askParams("Short name", [{ key: "short", label: "Short name", type: "text", default: shortNameOf(wb) ?? suggestShortName(wb.name, workbooks, wb.id), hint: "letters, digits and underscore; unique in the project; the long name is the one the Library shows" }], { confirmLabel: "Set" });
      if (p) (await runLazy("Loading names…", () => import("../store/bookNames"))).setBookShortName(wb.id, String(p.short));
    })(),
  },
  // Plan item 61 (W33): a blank sheet at the end of the book (store/sheetActions.ts). An Origin book keeps Origin's sheets.
  {
    id: "workbook.addSheet",
    label: "Add sheet",
    enabled: (t) => memberCount(t) > 0 && !t.node.children.some((c) => c.kind === "worksheet" && isOriginBookDataset(c.entity)),
    disabledReason: (t) => (memberCount(t) > 0 ? "an Origin book keeps Origin's sheets and their order" : "this workbook has no worksheets"),
    run: (t) => void runLazy("Loading sheets…", () => import("../store/sheetActions")).then((m) => m.addSheet(memberIds(t)[0])),
  },
  // PR J slice 2 (L0.32-L0.34): seeds the Combine dialog with THIS workbook
  // as the starting selection — the dialog itself is where the user
  // "chooses/confirms the selection" (uncheck any member before naming the
  // result), never a second full Library picker (see
  // CombineWorkbooksDialog.tsx's header). The richer entry point is the
  // dataset multi-select's own "Combine…" (lib/combineSeparateActions.ts) —
  // this one exists so a workbook is reachable without first hand-selecting
  // its members.
  {
    id: "workbook.combine",
    label: "Combine…",
    run: (t) => openCombineDialog({ workbookIds: [t.node.entity.id], worksheetIds: [] }),
  },
  // PR I (L0.23/L0.36): Copy/Duplicate now have a settled contract
  // (store/workbookTransfer.ts) — Paste is deliberately NOT a per-workbook
  // menu row (pasting targets a FOLDER or the Library root, not an existing
  // workbook — see commands/workbookTransferCommands.ts, which offers it as
  // a command-palette entry until this codebase grows a folder/root
  // context-menu surface to host it natively).
  {
    id: "workbook.copy",
    label: "Copy",
    enabled: (t) => memberCount(t) > 0,
    disabledReason: () => "this workbook has no worksheets to copy",
    run: (t) => void useApp.getState().copyWorkbookToClipboard(t.node.entity.id),
  },
  {
    id: "workbook.duplicate",
    label: "Duplicate",
    enabled: (t) => memberCount(t) > 0,
    disabledReason: () => "this workbook has no worksheets to duplicate",
    run: (t) => void useApp.getState().duplicateWorkbook(t.node.entity.id),
  },
];

export const workbookSourceActions: ContextAction<WorkbookActionTarget>[] = [
  {
    id: "workbook.revealSource",
    label: "Reveal source",
    enabled: (t) => t.node.entity.source != null,
    disabledReason: () => "no source path recorded",
    run: (t) => {
      // No OS-level "show in file explorer" integration exists yet (the
      // dataset menu doesn't have one either — L0.38 books it as a future
      // command). Surface the path through the app's own status/toast
      // channel rather than pretending a filesystem reveal happened.
      const path = t.node.entity.source!.path;
      useApp.getState().setStatus(`source: ${path}`);
      toast(path);
    },
  },
  {
    id: "workbook.properties",
    label: "Properties…",
    run: (t) => useWorkbookPropertiesDialog.getState().open(
      workbookProperties(t.node, useApp.getState().folders),
    ),
  },
];

export const workbookDeleteActions: ContextAction<WorkbookActionTarget>[] = [
  {
    id: "workbook.delete",
    // M8 (provisional, owner to confirm): a lone sheet shown as one row moves
    // to the trash like any dataset; a real workbook is deleted (its sheets
    // go to the trash, the grouping does not come back).
    label: (t) => (collapsedSheetOf(t.node) ? "Move to trash" : "Delete workbook"),
    destructive: true,
    // L0.45 (PR M, 2026-08-19): unconditionally enabled — workbookDeleteBlockers
    // is kept as plumbing but always returns null now (see its doc). The
    // real L0.45 gate is the confirm message below: it names EVERY
    // consequence — the workbook grouping loss AND (PR M) the full
    // downstream dependency impact — so the user chooses with full
    // information instead of the command being blocked outright.
    enabled: (t) => workbookDeleteBlockers(useApp.getState(), t.node.entity.id) == null,
    disabledReason: (t) => workbookDeleteBlockers(useApp.getState(), t.node.entity.id) ?? "",
    confirm: (t) => {
      const n = memberCount(t);
      // PR M (L0.45 + L0.55): the full downstream closure of every member
      // worksheet — bgRef chains, derived worksheets, fits — via the SAME
      // `downstreamOf` the recalc engine itself uses (lib/dependencyImpact.ts).
      // `removed: true` (review round P2): these members are DESTROYED, not
      // reimported — a member's own saved fit goes with it, so it must not
      // be listed as something that will merely go stale.
      const impact = computeDependencyImpact(useApp.getState().datasets, memberIds(t), { removed: true });
      const sheet = collapsedSheetOf(t.node);
      const impactText = hasDependencyImpact(impact) ? ` ${formatDependencyImpact(impact)}` : "";
      return {
        title: `Delete "${t.node.entity.name}"?`,
        // P1 fix: say exactly what happens. The WORKBOOK GROUPING is gone
        // for good the moment this runs (deleteWorkbook removes the
        // WorkbookNode outright) — only the member worksheets are
        // recoverable, and restoring one later (store/trash.ts's
        // restoreFromTrash self-heal) gives it a fresh workbook of its own
        // rather than reconstituting this one.
        message: `${
          sheet
            // An implicit single-sheet wrapper (shown as ONE Library row): the
            // user sees a plain dataset, so say only what they see.
            ? `"${sheet.entity.name}" will move to Trash.`
            : n > 0
            ? `${n} worksheet${n === 1 ? "" : "s"} will move to Trash and can be restored — but the "${t.node.entity.name}" workbook grouping itself is removed for good; each worksheet restored later becomes its own new workbook.`
            : "This workbook has no worksheets; the grouping is removed for good."
        }${impactText}`,
        confirmLabel: sheet ? "Move to trash" : "Delete workbook",
      };
    },
    run: (t) => {
      useApp.getState().deleteWorkbook(t.node.entity.id);
      toast(`deleted "${t.node.entity.name}"`);
    },
  },
];

/** Every fixed workbook action, flat — for a caller that wants the whole set
 *  without the dynamic per-folder Move-to list (workbookRowMenu.ts splices
 *  that in, matching datasetRowMenu.ts's own pattern). */
export const workbookActions: ContextAction<WorkbookActionTarget>[] = [
  ...workbookCoreActions,
  ...workbookSourceActions,
  ...workbookDeleteActions,
];

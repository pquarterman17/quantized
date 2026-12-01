// PR E-b2: one lifecycle menu contract for Library artifact nodes. Tiles,
// Tree artifact rows, and Details consume this builder so rename/duplicate/
// delete behavior and disabled reasons cannot drift by renderer.

import { openLibraryNode } from "./libraryOpen";
import { renameLibraryNode } from "../../lib/libraryRename";
import { askParams } from "../overlays/ParamDialog";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { useApp } from "../../store/useApp";
import { sendEditableFigureToReport } from "../../commands/sendEditableFigureToReport";
import { buildMenuItems, runContextAction, type ContextAction, type MenuEntry } from "../../lib/contextActions";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import { pagesReferencingFigure } from "../../lib/pageDocumentActions";
import { withAnalysisResultActions } from "../../store/analysisResultLazy";
import { isCommittedOutputResult } from "../../lib/committedOutputGraph";
import { reopenLabel } from "../../lib/committedOutputReopen";
import { libraryReopenPlan } from "./useResultOutOfDate";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { duplicateBlockedReason } from "../../lib/analysisResultDuplicate";
import { frozenRangeNote, relinkPlan } from "../../lib/figureRangeFrozen";

export type ArtifactNode = Extract<
  LibraryNode,
  { kind: "analysis-result" | "origin-figure" | "editable-figure" | "publication-figure" | "page" | "report" }
>;

interface ArtifactTarget {
  node: ArtifactNode;
  open: () => void;
}

function renameArtifact(target: ArtifactTarget): void {
  const { node } = target;
  void askParams(`Rename "${node.name}"`, [
    { key: "name", label: "Name", type: "text", default: node.name },
  ], { confirmLabel: "Rename" }).then((result) => {
    const name = result && String(result.name).trim();
    if (!name) return;
    // L1.4: the kind -> store-action mapping lives in ONE place now
    // (libraryRename.ts) so the Details renderer's inline editor and this
    // modal cannot drift apart on what "rename" calls.
    renameLibraryNode(node, name);
  });
}

/** A frozen figure made from a named range: why it cannot follow the range again now, or null (it can). */
const relinkBlock = (target: ArtifactTarget): string | null => {
  if (target.node.kind !== "editable-figure") return null;
  const s = useApp.getState();
  const doc = target.node.entity;
  const plan = relinkPlan(doc, s.namedRanges, s.datasets, s.plotWindows.some((w) => w.kind === "plot" && w.document?.id === doc.id));
  return plan.ok ? null : plan.reason;
};

const canRename = (target: ArtifactTarget): boolean => target.node.kind !== "origin-figure";
const analysisDuplicateBlock = (target: ArtifactTarget): string | null =>
  target.node.kind === "analysis-result" ? duplicateBlockedReason(target.node.entity, useApp.getState().datasets) : null;
const canDuplicate = (target: ArtifactTarget): boolean =>
  target.node.kind === "editable-figure" || target.node.kind === "publication-figure" || target.node.kind === "page"
  // The result workspace's own Duplicate (duplicateAnalysisResult), under the same gate.
  || (target.node.kind === "analysis-result" && analysisDuplicateBlock(target) === null);
const canDelete = canRename;

const artifactActions: MenuEntry<ArtifactTarget>[] = [
  {
    id: "artifact.open",
    label: "Open",
    enabled: (target) => target.node.kind !== "origin-figure" || target.node.entity.datasetId != null,
    disabledReason: () => "source workbook is unresolved",
    run: (target) => target.open(),
  },
  {
    // Lane RO: a committed analysis output reopens in its producing tool.
    id: "artifact.reopenInTool",
    label: (target) => target.node.kind === "analysis-result" ? reopenLabel(target.node.entity) : "Open in tool",
    hidden: (target) => target.node.kind !== "analysis-result" || !isCommittedOutputResult(target.node.entity),
    enabled: (target) => target.node.kind === "analysis-result" && libraryReopenPlan(target.node.entity, useApp.getState().datasets).ok,
    disabledReason: (target) => {
      if (target.node.kind !== "analysis-result") return "";
      const plan = libraryReopenPlan(target.node.entity, useApp.getState().datasets);
      return plan.ok ? "" : plan.reason;
    },
    run: (target) => {
      const id = target.node.entityId;
      void runLazy("Opening the tool…", () => import("../../store/toolReopenOpen"))
        .then((m) => m.openCommittedResultInTool(id), onLoadFailure);
    },
  },
  {
    // A frozen figure made from a named range keeps its rows on purpose; this makes it follow the range again.
    id: "artifact.relinkRange",
    label: "Re-link to range",
    hidden: (target) => target.node.kind !== "editable-figure" || frozenRangeNote(target.node.entity) === null,
    enabled: (target) => relinkBlock(target) === null,
    disabledReason: (target) => relinkBlock(target) ?? "",
    run: (target) => {
      const id = target.node.entityId;
      void runLazy("Re-linking the figure…", () => import("../../store/figureRangeRelink")).then((m) => { m.relinkFigureToRange(id); }, onLoadFailure);
    },
  },
  {
    id: "artifact.rename",
    label: "Rename…",
    enabled: canRename,
    disabledReason: () => "recovered Origin figure names come from the source project",
    run: renameArtifact,
  },
  {
    id: "artifact.duplicate",
    label: "Duplicate",
    enabled: canDuplicate,
    disabledReason: (target) => target.node.kind === "analysis-result"
      ? analysisDuplicateBlock(target) ?? ""
      : target.node.kind === "report"
        ? "report duplication is not available yet"
      : "recovered Origin figures are recreated from their source project",
    run: (target) => {
      const state = useApp.getState();
      if (target.node.kind === "editable-figure") state.duplicateEditableFigure(target.node.entityId);
      else if (target.node.kind === "publication-figure") state.duplicateFigureDoc(target.node.entityId);
      else if (target.node.kind === "page") state.duplicatePageDocument(target.node.entityId);
      else if (target.node.kind === "analysis-result") {
        const id = target.node.entityId;
        withAnalysisResultActions((m) => { void m.duplicateAnalysisResult(id); });
      }
    },
  },
  {
    id: "artifact.saveAsTemplate",
    label: "Save as Template…",
    hidden: (target) => target.node.kind !== "editable-figure",
    enabled: () => false,
    // H5c (frozen contract): an honest disabled stub, not a second create
    // path. Reverse-mapping an arbitrary editable FigureDocument's bindings
    // back into a QuickFigureMapping is out of scope for PR H — a Quick Plot
    // template is captured from the BUILDER's own live (dataset, mapping,
    // style), never derived from a finished figure (see plan item H, "what
    // stays open under P1.3").
    disabledReason: () => "save a Quick Plot template from the Quick Figure Builder instead",
    run: () => {},
  },
  {
    id: "artifact.addToReport",
    label: "Add to Report…",
    hidden: (target) => target.node.kind !== "editable-figure",
    run: (target) => {
      // Finding #9 (P3.6 review round 2): routed through the Plot menu's own
      // `commands/plotCommands.ts` helper — the SAME `runLazy` + `.then(onRun,
      // onLoadFailure)` shape (a pendingOps busy entry for the chunk fetch, a
      // danger toast, not a silent no-op, if it fails to load, and none of
      // lib/sendFigureToReport.ts's figure-spec/export machinery on the eager
      // bundle for a menu entry most sessions never open) now lives in ONE
      // place instead of being duplicated verbatim here.
      void sendEditableFigureToReport(useApp.getState, target.node.entityId);
    },
  },
  {
    id: "artifact.revealSource",
    label: "Show source in Library",
    enabled: (target) => target.node.source.datasetIds.length > 0,
    disabledReason: () => "no live source worksheet is available",
    run: (target) => useApp.getState().requestReveal(target.node.source.datasetIds[0]),
  },
  {
    id: "artifact.properties",
    label: "Properties…",
    enabled: () => false,
    disabledReason: () => "artifact properties arrive with the unified Properties panel",
    run: () => {},
  },
  { separator: true },
  {
    id: "artifact.delete",
    label: "Delete",
    destructive: true,
    enabled: canDelete,
    disabledReason: () => "recovered Origin figures are managed by their source import",
    confirm: (target) => {
      if (target.node.kind === "editable-figure") {
        const refs = pagesReferencingFigure(useApp.getState().pages, target.node.entityId);
        const affected = refs.length
          ? ` Used by ${refs.map((ref) => `"${ref.page.name}" (panel ${ref.labels.join(", ")})`).join("; ")}; those panels will show as missing.`
          : "";
        return { title: `Delete "${target.node.name}"?`, message: `The editable figure will be removed. Undo can restore it.${affected}`, confirmLabel: "Delete" };
      }
      if (target.node.kind === "page") {
        return { title: `Delete "${target.node.name}"?`, message: "The figure page will be removed. Undo can restore it.", confirmLabel: "Delete" };
      }
      if (target.node.kind === "analysis-result") {
        return { title: `Delete "${target.node.name}"?`, message: "The result record will be removed, but its linked worksheets and scientific data are kept. Undo can restore it.", confirmLabel: "Delete" };
      }
      return { title: `Delete "${target.node.name}"?`, message: "This artifact cannot be recovered unless it exists in a workspace you saved.", confirmLabel: "Delete" };
    },
    run: (target) => {
      const state = useApp.getState();
      if (target.node.kind === "editable-figure") state.deleteEditableFigure(target.node.entityId);
      else if (target.node.kind === "publication-figure") state.removeFigureDoc(target.node.entityId);
      else if (target.node.kind === "page") state.deletePageDocument(target.node.entityId);
      else if (target.node.kind === "report") state.removeReport(target.node.entityId);
      else if (target.node.kind === "analysis-result") {
        const id = target.node.entityId;
        withAnalysisResultActions((m) => m.removeAnalysisResult(id));
      }
    },
  },
];

export function isArtifactNode(node: LibraryNode): node is ArtifactNode {
  return node.kind === "analysis-result" || node.kind === "origin-figure" || node.kind === "editable-figure" || node.kind === "publication-figure"
    || node.kind === "page" || node.kind === "report";
}

export function buildArtifactMenu(node: ArtifactNode, open: () => void = () => openLibraryNode(node)): ContextMenuItem[] {
  return buildMenuItems(artifactActions, { node, open });
}

/** Delete an artifact through the SAME registry action the lifecycle menu
 *  uses — looked up BY ID, mirroring `removeDatasetConfirmed` — so the
 *  shared confirm (and the page-panel dependency warning) cannot be
 *  bypassed by a Delete keystroke. Honors the action's own `enabled` gate
 *  (a keystroke must never confirm-then-no-op): a source-managed recovered
 *  Origin figure is a consumed no-op, exactly like its disabled menu item. */
export function deleteArtifactConfirmed(node: ArtifactNode): void {
  const action = artifactActions.find(
    (entry): entry is ContextAction<ArtifactTarget> => !("separator" in entry) && entry.id === "artifact.delete",
  );
  if (!action) throw new Error("artifact.delete missing from the artifact action registry");
  const target: ArtifactTarget = { node, open: () => openLibraryNode(node) };
  if (action.enabled && !action.enabled(target)) return;
  runContextAction(action, target);
}

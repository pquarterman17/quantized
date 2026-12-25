// PR E-b2: one lifecycle menu contract for Library artifact nodes. Tiles,
// Tree artifact rows, and Details consume this builder so rename/duplicate/
// delete behavior and disabled reasons cannot drift by renderer.

import { openLibraryNode } from "./libraryOpen";
import { renameLibraryNode } from "../../lib/libraryRename";
import { askParams } from "../overlays/ParamDialog";
import type { ContextMenuItem } from "../overlays/ContextMenu";
import { useApp } from "../../store/useApp";
import { sendEditableFigureToReport } from "../../commands/sendEditableFigureToReport";
import { tidySeparators } from "./rowMenuGroups";
import { buildMenuItems, runContextAction, type ContextAction, type MenuEntry } from "../../lib/contextActions";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import { requestLibraryDelete } from "../../lib/datasetRemoval";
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
    id: "artifact.revealSource",
    label: "Show source",
    enabled: (target) => target.node.source.datasetIds.length > 0,
    disabledReason: () => "no live source worksheet is available",
    run: (target) => useApp.getState().requestReveal(target.node.source.datasetIds[0]),
  },
  { separator: true },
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
    hidden: (target) => target.node.kind === "report", // nothing to offer
    enabled: canDuplicate,
    disabledReason: (target) => target.node.kind === "origin-figure"
      ? "recovered Origin figures are recreated from their source project"
      : analysisDuplicateBlock(target) ?? "",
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
    id: "artifact.addToReport",
    label: "Add to report…",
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
  { separator: true },
  {
    id: "artifact.delete",
    label: "Delete",
    danger: true,
    enabled: canDelete,
    disabledReason: () => "recovered Origin figures are managed by their source import",
    run: (target) => {
      const { kind, entityId, name } = target.node;
      if (kind !== "origin-figure") requestLibraryDelete({ kind: "artifact", type: kind, id: entityId, name });
    },
  },
];

export function isArtifactNode(node: LibraryNode): node is ArtifactNode {
  return node.kind === "analysis-result" || node.kind === "origin-figure" || node.kind === "editable-figure" || node.kind === "publication-figure"
    || node.kind === "page" || node.kind === "report";
}

export function buildArtifactMenu(node: ArtifactNode, open: () => void = () => openLibraryNode(node)): ContextMenuItem[] {
  const items = tidySeparators(buildMenuItems(artifactActions, { node, open }));
  return items.map((i) => ("run" in i && i.label === "Rename…" ? { ...i, shortcutLabel: "F2" } : "run" in i && i.label === "Delete" ? { ...i, shortcutLabel: "Del" } : i));
}

/** Delete / F2 on a focused artifact row run the SAME registry actions as its menu (a disabled one is a no-op). */
export function runArtifactAction(node: ArtifactNode, id: "artifact.delete" | "artifact.rename"): void {
  const action = artifactActions.find((entry): entry is ContextAction<ArtifactTarget> => !("separator" in entry) && entry.id === id);
  if (!action) throw new Error(`${id} missing from the artifact action registry`);
  const target: ArtifactTarget = { node, open: () => openLibraryNode(node) };
  if (action.enabled?.(target) ?? true) runContextAction(action, target);
}

export const deleteArtifactConfirmed = (node: ArtifactNode): void => runArtifactAction(node, "artifact.delete");

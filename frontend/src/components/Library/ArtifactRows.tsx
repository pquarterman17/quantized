// Light tree rows for the artifact kinds that DON'T reuse an existing
// row component (LIBRARY_WORKBOOK_UX_PLAN PR C): editable figures,
// publication figures, pages, reports. Origin figures reuse FigureRow.tsx and
// worksheets reuse DatasetRow.tsx — both predate this hierarchy and carry
// their own established open/menu handlers (read per the plan's C brief); a
// generic name+glyph+meta row here would be strictly worse for them. These
// original four kinds had no equivalent tree row at all before this PR — only a flat
// Library SECTION (EditableFiguresSection etc.) — so there's nothing
// established to preserve; per L0.25 a single click SELECTS and double-click/
// Enter opens via the shared `openLibraryNode` dispatcher (the SAME action
// each section's own "open" button already calls), which also records L0.6's
// workbookLastChild.
//
// Deliberately no context menu yet: L0.39/L0.40 name new commands for these
// kinds, but only the WORKBOOK menu has a settled contract in this PR — see
// the plan's C scope note. Rename/duplicate/delete for these stay reachable
// through their existing flat-section buttons (search mode) until a later
// PR gives the tree row its own menu.

import { frozenFigureNote } from "../../lib/figureRangeFrozen";
import type { LibraryNode } from "../../lib/libraryHierarchy";
import { innerTabIndex, spaceActivates, type TreeItemProps } from "../../lib/libraryTreeNav";
import { useApp } from "../../store/useApp";
import { useLibraryStore } from "../../store/hooks/useLibraryStore";
import FigurePdfTick from "./FigurePdfTick";
import { openLibraryNode } from "./libraryOpen";
import { useResultOutOfDate } from "./useResultOutOfDate";
import {
  FROZEN_MARK,
  FROZEN_TITLE,
  LIBRARY_NODE_GLYPH,
  LIBRARY_NODE_LABEL,
} from "./nodeIcons";

type ArtifactNode = Extract<
  LibraryNode,
  { kind: "analysis-result" | "editable-figure" | "publication-figure" | "page" | "report" }
>;

interface Props {
  node: ArtifactNode;
  depth: number;
  treeItem?: TreeItemProps;
}

/** name -> Dataset, for the two kinds (editable figure, report) whose meta
 *  line names their bound worksheet. Publication figures and pages show
 *  self-contained meta (style / rows×cols) and don't need this lookup. */
function useDatasetName(datasetId: string | null | undefined): string {
  const datasets = useApp((s) => s.datasets);
  if (!datasetId) return "unbound";
  return datasets.find((d) => d.id === datasetId)?.name ?? "unbound";
}

/** UX-004: the glyph now comes from the ONE shared vocabulary
 *  (`nodeIcons.ts`), not from a literal here. Before, `page` wore ▦ — the
 *  same mark FolderRow gave a Folder — and `report` wore ▤, the same mark
 *  WorkbookRow gave a Workbook, so three entity kinds were indistinguishable
 *  in one tree. A publication figure swapped its TYPE mark (◉ -> ❄) to say
 *  "frozen", which left a frozen one with no type mark at all; frozen-ness is
 *  now a separate ❄ status mark beside the name, so type and status are two
 *  channels instead of one overloaded slot. */
function metaOf(node: ArtifactNode, datasetName: string, outOfDate: boolean): string {
  switch (node.kind) {
    case "editable-figure": {
      // A frozen figure made from a named range keeps its rows on purpose: say so, beside the worksheet it was cut from.
      const frozen = frozenFigureNote(node.entity);
      return frozen ? `${datasetName} · ${frozen}` : datasetName;
    }
    case "publication-figure":
      return node.entity.config.style;
    case "page":
      return `${node.entity.rows}×${node.entity.cols}`;
    case "report":
      return datasetName;
    case "analysis-result":
      return `${node.entity.producer.label}${outOfDate ? " · Out of date" : ""}`;
  }
}

/** Hover title — kind-specific, wording IDENTICAL to each kind's flat
 *  section (EditableFiguresSection / SavedFiguresSection / PagesSection /
 *  ReportsSection), so the tree row and the search-mode section describe the
 *  same object the same way — and so the E2E journeys' title-based locators
 *  (figure-document-roundtrip et al.) address either rendering unchanged. A
 *  generic `open "name"` dropped the kind — worse hover text, and the reason
 *  four save/reopen journeys went red in tree mode. */
function openTitle(node: ArtifactNode): string {
  switch (node.kind) {
    case "editable-figure":
      return `open editable figure "${node.name}"`;
    case "publication-figure":
      return `open publication figure "${node.name}"${node.entity.live ? "" : " (frozen data)"} in Publication Preview`;
    case "page":
      return `open saved page "${node.name}"`;
    case "report":
      return `open report "${node.name}"`;
    case "analysis-result":
      return `open analysis result "${node.name}"`;
  }
}

export default function ArtifactRow({ node, depth, treeItem }: Props) {
  const datasetId =
    node.kind === "editable-figure" ? node.entity.bindings.datasetId
      : node.kind === "report" ? node.entity.datasetId
      : null;
  const datasetName = useDatasetName(datasetId);
  const selection = useLibraryStore((s) => s.librarySelection);
  const selected = selection?.kind === node.kind && selection.id === node.entityId;
  const outOfDate = useResultOutOfDate(node.kind === "analysis-result" ? node.entity : null);
  const meta = metaOf(node, datasetName, outOfDate);
  const frozen = node.kind === "publication-figure" && !node.entity.live;
  // L0.25 (PR #139 review): single click SELECTS (librarySelection now
  // carries artifact kinds), double-click — and Enter, via LibraryTree —
  // opens; right-click selects (its menu arrives with L0.39/L0.40).
  const select = () => useApp.getState().setLibrarySelection({ kind: node.kind, id: node.entityId });
  // V1: in the tree the anchor is a <div role="treeitem"> (ARIA-in-HTML bars
  // that role on a <button>), so Space selects here as a button's would;
  // Enter stays LibraryTree's (open).
  const Anchor = treeItem ? "div" : "button";

  return (
    <Anchor
      className={`qzk-fig-item${selected ? " selected" : ""}`}
      data-lib-row={node.key}
      style={depth ? { paddingLeft: 8 + depth * 14 } : undefined}
      title={openTitle(node)}
      {...treeItem}
      onClick={select}
      onKeyDown={treeItem ? (e) => spaceActivates(e, select) : undefined}
      onDoubleClick={() => openLibraryNode(node)}
      onContextMenu={select}
    >
      <span className="qzk-fig-name">
        {node.kind === "editable-figure" && <FigurePdfTick id={node.entityId} name={node.name} tabIndex={innerTabIndex(treeItem)} />}
        <span className="qzk-ds-icon" aria-hidden="true" title={LIBRARY_NODE_LABEL[node.kind]}>
          {LIBRARY_NODE_GLYPH[node.kind]}
        </span>
        {node.name}
        {frozen && <span className="qzk-frozen-mark" title={FROZEN_TITLE}>{FROZEN_MARK}</span>}
      </span>
      <span className="qzk-fig-meta">{meta}</span>
    </Anchor>
  );
}

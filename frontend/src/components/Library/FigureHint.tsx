// "figures: N" on a COLLAPSED project folder or workbook row that holds graph pages. A project import lands
// collapsed (UX-R3), so a page has no Library row until its workbook opens and only the Library filter finds it
// (plan #1295). The hint says the pages are there; its button opens the row and everything under it that
// holds a page, so the pages appear in one click. It is a real <button>: Tab (outside the tree's roving
// stop), Enter and Space reach it, and its label names the count and the owner for a screen reader.

import { useMemo } from "react";

import type { LibraryNode } from "../../lib/libraryHierarchy";
import { innerTabIndex, type TreeItemProps } from "../../lib/libraryTreeNav";
import { figureRowCount } from "../../lib/libraryPages";
import { plural } from "../../lib/plural";
import { useApp } from "../../store/useApp";
import Icon from "../primitives/Icon";
import { SPARK } from "../../lib/glyphPathsPanels";

/** The Origin graph pages under `node`, and the containers on the way to them (those must open to show them). */
function pagesUnder(node: LibraryNode, shut: LibraryNode[] = []): { n: number; shut: LibraryNode[] } {
  let n = figureRowCount(node.children); // a multi-layer page is one row, so it counts once
  for (const child of node.children) {
    if (child.kind !== "origin-figure") {
      const below = pagesUnder(child, shut);
      if (below.n > 0) shut.push(child);
      n += below.n;
    }
  }
  return { n, shut };
}

/** Open `node` and every folder, workbook and figure group beneath it that leads to a page. */
function openToPages(node: LibraryNode, shut: LibraryNode[]): void {
  useApp.setState((s) => {
    const add = (list: string[], kind: LibraryNode["kind"]) => {
      const ids = [node, ...shut].filter((c) => c.kind === kind).map((c) => c.entityId);
      return [...list, ...ids.filter((id) => !list.includes(id))];
    };
    return {
      expandedFolders: add(s.expandedFolders, "folder"),
      expandedWorkbookIds: add(s.expandedWorkbookIds, "workbook"),
      expandedOriginGroupIds: add(s.expandedOriginGroupIds, "origin-group"),
    };
  });
}

export default function FigureHint({ node, expanded, treeItem }: { node: LibraryNode; expanded: boolean; treeItem?: TreeItemProps }) {
  const under = useMemo(() => (expanded ? null : pagesUnder(node)), [node, expanded]);
  if (!under || under.n === 0) return null;
  const label = `Show ${under.n} figure${plural(under.n)} in ${node.name}`;
  return (
    <button
      className="qzk-figure-hint"
      tabIndex={innerTabIndex(treeItem)}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        openToPages(node, under.shut);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span className="qzk-figure-hint-glyph" aria-hidden="true"><Icon d={SPARK} /></span>
      <span className="qzk-figure-hint-word">figures: </span>
      {under.n}
    </button>
  );
}

// The block / span half of the Figure Page session (docs/mixed_content_page.md): add a map snapshot or a values table as
// a slot, give a slot a span, refresh a table snapshot from its source. Split out of useFigurePage.ts (near its size habit).
// Each action is ONE session edit, and so one undo step (usePageSession.ts); a typed span folds into one step per slot.

import type { Dispatch, SetStateAction } from "react";
import { coveredSlots, spanIssue, type PageSlot } from "../../../lib/figurepageActions";
import { tableBlockOf, tableRevision, type PageBlock, type TableBlock } from "../../../lib/pageBlock";
import { liveTableLayers } from "../../../store/pageTableLayers";
import { slotBlock } from "../../../lib/pageBlockSlots";
import type { PageSessionApi } from "./usePageSession";

export interface PageBlocks {
  addBlock: (block: PageBlock) => void;
  setSpan: (i: number, rows: number, cols: number) => void;
  refreshBlock: (i: number) => void;
}

export function usePageBlocks(
  slots: PageSlot[], edit: PageSessionApi["edit"], rows: number, cols: number,
  selected: number | null, setSelected: Dispatch<SetStateAction<number | null>>, setStatus: (m: string, tone?: "danger") => void,
): PageBlocks {
  function addBlock(block: PageBlock): void {
    const covered = coveredSlots(slots, rows, cols);
    const free = (j: number) => !slots[j].source && !covered.has(j);
    const at = selected !== null && free(selected) ? selected : slots.findIndex((_, j) => free(j));
    if (at < 0) {
      setStatus("every slot is full: clear one or add a row/column, then add the block");
      return;
    }
    edit("add block", null, (_d, prev) => ({ slots: prev.map((s, j) => (j === at ? { ...s, source: { kind: "block" as const, id: block.id, name: block.name }, block: block as unknown as Record<string, unknown> } : s)) }));
    setSelected(at);
  }
  function setSpan(i: number, r: number, c: number): void {
    const span = { rows: Math.max(1, Math.round(r)), cols: Math.max(1, Math.round(c)) };
    const why = spanIssue(slots, rows, cols, i, span);
    if (why) {
      setStatus(`cannot span: ${why}`, "danger");
      return;
    }
    edit("span", `span-${i}`, (_d, prev) => ({ slots: prev.map((s, j) => (j === i ? { ...s, span: span.rows * span.cols > 1 ? span : undefined } : s)) }));
  }
  function refreshBlock(i: number): void {
    const b = slotBlock(slots[i]);
    if (!b || b.kind !== "table" || b.source.kind !== "table-layer") return;
    const live = liveTableLayers().find((l) => l.key === b.source.id);
    if (!live) {
      setStatus("the source table is gone: this snapshot stays as it was", "danger");
      return;
    }
    const next: TableBlock = { ...tableBlockOf(live.windowId, live.windowName, live.layer, new Date()), id: b.id, name: b.name };
    if (tableRevision(next.rows, next.header) === b.source.revision) return;
    edit("refresh block", null, (_d, prev) => ({ slots: prev.map((s, j) => (j === i ? { ...s, block: next as unknown as Record<string, unknown> } : s)) }));
  }
  return { addBlock, setSpan, refreshBlock };
}

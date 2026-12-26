// The "Snapshot blocks" part of the Figure Page's source column, and the span fields of the selected slot
// (docs/mixed_content_page.md). Map snapshots come from the project's reports (what "Add to report" put there), values
// tables from the table layers of the open plot windows. Presentation only: the actions live in usePageBlocks.

import { useApp } from "../../../store/useApp";
import { NumberField } from "../../primitives/NumberField";
import { Button } from "../../primitives";
import { mapSnapshotsIn, resultChartsIn, isOutOfDate, statusNote, tableBlockOf, type BlockStatus, type PageBlock } from "../../../lib/pageBlock";
import { liveTableLayers } from "../../../store/pageTableLayers";
import type { PageBlocks } from "./usePageBlocks";
import Icon from "../../primitives/Icon";
import { GRID, HALF, SIDEBAR } from "../../../lib/glyphPathsPanels";

const ROW: React.CSSProperties = { padding: "3px 6px", borderRadius: 4, border: "1px solid var(--border)", background: "var(--surface-1)", fontSize: 12, textAlign: "left", font: "inherit", color: "inherit", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

export function PageBlockSources({ onAdd }: { onAdd: (b: PageBlock) => void }) {
  const reports = useApp((s) => s.reports);
  useApp((s) => s.plotWindows); // the table layers of these windows (and the focused one's live ones, below)
  useApp((s) => s.layers);
  const maps = mapSnapshotsIn(reports);
  const charts = resultChartsIn(reports);
  const tables = liveTableLayers();
  return (
    <>
      <label className="qzk-field-lbl">Snapshot blocks</label>
      {maps.length + charts.length + tables.length === 0 && <div style={{ fontSize: 12, color: "var(--text-faint)" }}>(add a map or a result chart to a report, or a results table to a graph)</div>}
      {maps.map((m, i) => (
        <button key={`m${i}`} type="button" style={ROW} onClick={() => onAdd(m)} title={`Map snapshot taken ${m.source.at}, revision ${m.source.revision}`}>
          <Icon d={GRID} />{m.name}
        </button>
      ))}
      {charts.map((c, i) => (
        <button key={`c${i}`} type="button" style={ROW} onClick={() => onAdd(c)} title={`Result chart taken ${c.source.at}: drawn as a vector panel from its own data`}>
          <Icon d={HALF} />{c.name}
        </button>
      ))}
      {tables.map((t) => (
        <button key={t.key} type="button" style={ROW} onClick={() => onAdd(tableBlockOf(t.windowId, t.windowName, t.layer, new Date()))} title="Values table: a snapshot of this table layer's cells">
          <span><Icon d={SIDEBAR} /> {t.windowName} table</span>
        </button>
      ))}
    </>
  );
}

/** Span fields of the selected slot, and the block's status line with Refresh for a table snapshot. */
export function SlotSpanFields({ index, span, status, block, blocks }: { index: number; span: { rows: number; cols: number } | undefined; status: BlockStatus | null; block: PageBlock | null; blocks: PageBlocks }) {
  const [r, c] = [span?.rows ?? 1, span?.cols ?? 1];
  return (
    <>
      <label className="qzk-field-lbl">Span (rows × cols)</label>
      <div style={{ display: "flex", gap: 6 }}>
        <NumberField aria-label="Rows spanned" value={r} onChange={(v) => blocks.setSpan(index, Number(v) || 1, c)} width={60} />
        <NumberField aria-label="Columns spanned" value={c} onChange={(v) => blocks.setSpan(index, r, Number(v) || 1)} width={60} />
      </div>
      {status && block && statusNote(block, status) && <div role="note" className="qzk-helptext" style={{ color: isOutOfDate(status) ? "var(--danger)" : "var(--text-dim)" }}>{statusNote(block, status)}</div>}
      {status === "changed" && <Button onClick={() => blocks.refreshBlock(index)}>Refresh from source</Button>}
    </>
  );
}

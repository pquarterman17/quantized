// Drag a legend row between two other rows to reorder the curves (draw order). The row is also a CHANNEL_DND source
// (drop on an axis band re-axes it), so a drop on a ROW GAP is told apart by landing on another row of the same
// legend: that row carries `data-qz-row-drop` while the drag is over it, which AxisDropZones reads to stand aside.
// The ▲/▼ buttons stay the keyboard path. One undo step: `setSeriesOrder` is one.

import { useState, type CSSProperties, type DragEvent } from "react";

import { legendDrag, moveInOrder } from "../../lib/legendDrag";
import { useApp } from "../../store/useApp";

export interface RowReorder {
  /** Props for the row holding `channel` (spread on its element). */
  rowProps: (channel: number) => {
    onDragOver: (e: DragEvent<HTMLElement>) => void;
    onDragLeave: (e: DragEvent<HTMLElement>) => void;
    onDrop: (e: DragEvent<HTMLElement>) => void;
    "data-qz-row-drop"?: "";
    style?: CSSProperties;
  };
}

/** `plotted` = the draw order; `flip` = the legend lists the rows in the opposite order (a waterfall lists the top trace first). */
export function useLegendRowReorder(plotted: number[], datasetId: string | undefined, flip: boolean): RowReorder {
  const setSeriesOrder = useApp((s) => s.setSeriesOrder);
  const [over, setOver] = useState<{ channel: number; below: boolean } | null>(null);
  const valid = (channel: number): boolean => {
    const d = legendDrag();
    return !!d && d.datasetId === datasetId && d.channel !== channel && plotted.includes(d.channel) && plotted.includes(channel);
  };
  const below = (e: DragEvent<HTMLElement>): boolean => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY > r.top + r.height / 2;
  };
  return {
    rowProps: (channel) => ({
      onDragOver: (e) => {
        if (!valid(channel)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const b = below(e);
        if (over?.channel !== channel || over.below !== b) setOver({ channel, below: b });
      },
      onDragLeave: (e) => {
        if (over?.channel === channel && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
      },
      onDrop: (e) => {
        if (!valid(channel)) return;
        e.preventDefault();
        const d = legendDrag()!;
        const next = moveInOrder(plotted, d.channel, channel, below(e) !== flip);
        setOver(null);
        if (next) setSeriesOrder(next);
      },
      ...(over?.channel === channel
        ? {
            "data-qz-row-drop": "" as const,
            style: { boxShadow: `inset 0 ${over.below ? "-" : ""}2px 0 var(--accent)` },
          }
        : {}),
    }),
  };
}

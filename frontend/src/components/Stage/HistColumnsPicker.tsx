// "+ columns" for the Stat Stage histogram: the other columns to bin in the
// same graph as the value column (one translucent bar set each, shared bin
// edges; Origin's multi-column histogram). A fit applies to one column only.
import { useState } from "react";

import { ownerWin } from "../../lib/ownDocument";
import { Checkbox } from "../primitives/Checkbox";
import type { StatColumn } from "./useStatStageTypes";

export default function HistColumnsPicker({
  columns,
  valueCol,
  picked,
  onChange,
  also = [],
  title = "Bin more columns in this graph (shared bins)",
  idle = "+ columns",
}: {
  columns: readonly StatColumn[];
  valueCol: number;
  picked: readonly number[];
  onChange: (cols: number[]) => void;
  /** Columns the list leaves out besides `valueCol` (they are already in the plot another way). */
  also?: readonly number[];
  title?: string;
  /** The summary while nothing is picked. */
  idle?: string;
}) {
  // The list is fixed under its summary: inside the toolbar (a scrolling box) an absolute list was cut off.
  const [at, setAt] = useState<{ top: number; left: number; room: number } | null>(null);
  const others = columns.filter((c) => c.index !== valueCol && !also.includes(c.index));
  if (!others.length) return null;
  const toggle = (index: number, on: boolean) =>
    onChange(on ? [...picked, index] : picked.filter((c) => c !== index));
  return (
    <details
      style={{ fontSize: 11 }}
      onToggle={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setAt(e.currentTarget.open ? { top: r.bottom + 2, left: r.left, room: ownerWin(e.currentTarget).innerHeight - r.bottom - 10 } : null);
      }}
    >
      <summary title={title}>
        {picked.length ? `+ ${picked.length} column${picked.length > 1 ? "s" : ""}` : idle}
      </summary>
      <div
        className="qzk-popover"
        style={{ position: "fixed", zIndex: 5, padding: 6, overflow: "auto", top: at?.top, left: at?.left, maxHeight: Math.max(80, Math.min(220, at?.room ?? 220)) }}
      >
        {others.map((c) => (
          <Checkbox key={c.index} checked={picked.includes(c.index)} onChange={(on) => toggle(c.index, on)}>
            {c.label}
          </Checkbox>
        ))}
      </div>
    </details>
  );
}

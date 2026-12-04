// One cell of a read-only text column in the worksheet grid (an imported text column, GridRow's `textCell`).

import type { TextColumn } from "../../../lib/originTextColumns";

export default function TextCell({ t, r, width, colindex }: { t: TextColumn; r: number; width: number; colindex?: number }) {
  return (
    <div role="gridcell" aria-colindex={colindex} className="qzk-grid-cell" style={{ width, flexShrink: 0, textAlign: "left", color: "var(--text-dim)" }} title="read-only text column">
      {t.rows[r] ?? ""}
    </div>
  );
}

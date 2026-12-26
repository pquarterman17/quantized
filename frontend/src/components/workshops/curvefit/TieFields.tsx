// Curve Fit's ties: a parameter computed from the others ("2*amp", "p1+0.5")
// instead of fitted on its own. The server resolves and checks the expression
// (calc.fit_constraints) and propagates the source's uncertainty to it.

import { useState } from "react";

import type { FitParamRow } from "../../../lib/fitParams";
import { Button } from "../../primitives";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../../lib/glyphPaths";

export default function TieFields({ rows, setRow }: { rows: FitParamRow[]; setRow: (index: number, patch: Partial<FitParamRow>) => void }) {
  const tied = rows.filter((r) => r.tie?.trim()).length;
  const [open, setOpen] = useState(tied > 0);
  return (
    <div style={{ marginTop: 6 }}>
      <Button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} title="Compute a parameter from the others instead of fitting it">
        {open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />} Ties{tied ? ` · ${tied}` : ""}
      </Button>
      {open && (
        <div style={{ marginTop: 4 }}>
          {rows.map((row, i) => (
            <div key={row.name} style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
              <span style={{ flex: "0 0 72px", overflow: "hidden", textOverflow: "ellipsis" }} title={`p${i + 1}`}>{row.name} =</span>
              <input
                className="qz-input"
                style={{ flex: 1, minWidth: 0 }}
                value={row.tie ?? ""}
                placeholder="free"
                aria-label={`Tie ${row.name}`}
                spellCheck={false}
                onChange={(e) => setRow(i, { tie: e.target.value })}
              />
            </div>
          ))}
          <div className="qzk-helptext" style={{ marginTop: 4 }}>
            e.g. 2*{rows[0]?.name}; blank = free
          </div>
        </div>
      )}
    </div>
  );
}

// Curve Fit — "Results table on graph" (Origin's NLFit parameter table on the
// graph; single, global and batch fits all use it). Adds a graph TABLE layer
// (store/graphLayerEdit.ts, one undo step) whose cells come from
// lib/fitTableLayer.ts, so the screen and the vector export draw the same text.
//
// The layer is a SNAPSHOT: it holds text, not a link to the fit. After a
// re-fit, "Update table" rewrites the table this control added (still on the
// graph) as one undo step; Add always makes a new one. Lazy chunk.

import { useState } from "react";

import { DEFAULT_WANT, fitToCaps, TABLE_LIMIT, type FitTableWant } from "../../../lib/fitTableLayer";
import type { TableOwner } from "../../../lib/graphLayersSanitize";
import { addFitTableLayer, lastFitTable, tableOwnerFor } from "../../../store/fitTableAdd";
import { layersOf, patchLayer } from "../../../store/graphLayerEdit";
import { beginFitTableDrag, endFitTableDrag, focusedPlotArea } from "../../Stage/fitTableDrag";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";

interface Props {
  /** Identifies what the table is of (kind + dataset), for "Update table". */
  sourceKey: string;
  /** The table cells for the chosen statistics. */
  build: (want: FitTableWant) => string[][];
  /** Offer the χ² / N rows (a batch table has neither). */
  stats?: readonly (keyof FitTableWant)[];
  /** The fitted points: the table goes over their emptiest corner, clear of the fit label. */
  data?: { x: readonly number[]; y: readonly number[] };
  /** The curve the table is made for (its dataset and Y channel): a stacked or paneled view puts the table on the panel that holds it. */
  owner?: TableOwner | null;
}

const LABEL: Record<keyof FitTableWant, string> = { r2: "R²", chiSqRed: "χ² (reduced)", chiSq: "χ² (sum of squares)", n: "Point count" };

export default function FitTableControls({ sourceKey, build, stats = ["r2", "chiSqRed", "chiSq", "n"], data, owner }: Props) {
  const setStatus = useApp((s) => s.setStatus);
  const layers = useApp((s) => s.layers);
  const focusedWindowId = useApp((s) => s.focusedWindowId);
  const [want, setWant] = useState<FitTableWant>(DEFAULT_WANT);
  // A layer deleted since is no longer found.
  const prior = lastFitTable.get(sourceKey);
  const existing = prior !== undefined && prior.windowId === (focusedWindowId ?? "") && layers.some((l) => l.id === prior.layerId && l.kind === "table");

  const cells = () => {
    const { rows, cut } = fitToCaps(build(want));
    return { rows, note: cut ? ` (cut to ${TABLE_LIMIT})` : "" };
  };
  const add = () => {
    const { rows, note } = cells();
    addFitTableLayer({ sourceKey, rows, note, data, area: focusedPlotArea(), owner });
  };
  const update = () => {
    if (!prior) return;
    const current = layersOf(prior.windowId).find((l) => l.id === prior.layerId);
    if (!current || current.kind !== "table") return;
    if (JSON.stringify(current.rows) !== prior.rows) {
      setStatus("the results table was edited since it was added, so it was not overwritten: delete it or Add a new table");
      return;
    }
    const { rows, note } = cells();
    lastFitTable.set(sourceKey, { ...prior, rows: JSON.stringify(rows) });
    // the new fit may be of another channel: the owner follows it (cleared when it names none)
    const made = tableOwnerFor(sourceKey, owner);
    patchLayer(prior.layerId, { rows, curves: made ? [{ datasetId: made.datasetId, xKey: null, yKey: made.yKey, label: "" }] : undefined }, "update fit results table", prior.windowId);
    setStatus(`updated the results table on the graph${note}`);
  };

  return (
    <>
    <div
      draggable
      role="button"
      tabIndex={0}
      data-testid="fit-table-grip"
      className="qzk-fit-table-grip"
      title="Drag this onto a graph to put the results table where you drop it (the button below adds it at the default spot)"
      onDragStart={(e) => beginFitTableDrag(e, { sourceKey, make: cells, data, owner })}
      onDragEnd={endFitTableDrag}
      style={{ marginTop: 10, cursor: "grab", display: "inline-flex", alignItems: "center", gap: 6, padding: "2px 8px", border: "1px dashed var(--border)", borderRadius: 4, color: "var(--text-dim)", fontSize: "var(--font-size-sm)", userSelect: "none" }}
    >
      <span aria-hidden>⠿</span>Drag the results table onto a graph
    </div>
    <details style={{ marginTop: 6 }}>
      <summary className="qzk-field-lbl">Results table on graph</summary>
      <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {stats.map((k) => (
            <Checkbox key={k} checked={want[k]} onChange={(v) => setWant((w) => ({ ...w, [k]: v }))}>{LABEL[k]}</Checkbox>
          ))}
        </div>
        <div className="qzk-helptext" style={{ color: "var(--text-faint)", whiteSpace: "normal" }}>
          Parameters ± errors go in a table on the current graph (move or resize it there). It is a snapshot of this fit:
          re-running the fit does not change it, so press Update table afterwards. It never sits on text; in an export with no clear room it leaves out the R² or χ² rows the fit label already prints.
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <Button size="sm" onClick={add}>Add results table to graph</Button>
          {existing && <Button size="sm" onClick={update} title="Rewrite the table this panel added, from the current fit">Update table</Button>}
        </div>
      </div>
    </details>
    </>
  );
}

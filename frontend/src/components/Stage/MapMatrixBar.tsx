// The matrix bar on the Map tab: the sheet tabs of the matrices in this matrix's book, where the matrix stands against its worksheet
// source (current / changed / gone), and the matrix menu (Update from the worksheet, X and Y, size, conversions). Shown for a native-grid
// map: a matrix from a worksheet range, an imported matrix book, an image.
import { useMemo, useState } from "react";

import { matrixStanding } from "../../lib/matrixStanding";
import { MATRIX_SOURCE_KEY } from "../../lib/matrixSource";
import { onTabListKeyDown } from "../../lib/tabListKeys";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import ContextMenu from "../overlays/ContextMenu";
import { matrixMenuItems } from "./matrixMenu";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

// a colour picture has the stage of its own (PictureStage) and only a 2 x 2 placeholder under it: no matrix bar for it
export const isMatrix = (d: Dataset | undefined): d is Dataset =>
  d?.data.metadata["map_grid"] === "native" && Array.isArray(d.data.metadata["map_shape"]) && d.data.metadata["picture"] === undefined;

/** The bar is one line of this height at the foot of the stage; the map host leaves this room so no tick label or title is covered. */
export const MATRIX_BAR_PX = 30;

export default function MapMatrixBar({ datasetId, tabs }: { datasetId: string | null; tabs: boolean }) {
  const datasets = useApp((s) => s.datasets);
  const activate = useApp((s) => s.activateFromLibrary);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const ds = datasets.find((d) => d.id === datasetId);
  const sourceId = (ds?.data.metadata[MATRIX_SOURCE_KEY] as { source?: unknown } | undefined)?.source;
  const source = typeof sourceId === "string" ? datasets.find((d) => d.id === sourceId) : undefined;
  const standing = useMemo(() => (ds ? matrixStanding(ds, source) : null), [ds, source]);
  const sheets = useMemo(() => (ds?.workbookId ? datasets.filter((d) => d.workbookId === ds.workbookId && isMatrix(d)) : []), [datasets, ds]);
  if (!isMatrix(ds)) return null;
  const tone = standing?.standing.kind === "changed" || standing?.standing.kind === "broken" || standing?.standing.kind === "gone" ? "var(--danger, #c0392b)" : undefined;
  return (
    <div className="qzk-glass qzk-ds-meta" data-matrix-bar="" style={{ position: "absolute", left: 8, right: 8, bottom: 4, height: MATRIX_BAR_PX - 6, display: "flex", alignItems: "center", gap: 8, padding: "0 8px", overflow: "hidden", whiteSpace: "nowrap" }}>
      {tabs && sheets.length > 1 && (
        <div className="qzk-sheet-tablist" role="tablist" aria-label="Matrices of this book" style={{ maxWidth: "50%", overflowX: "auto", flexShrink: 0 }} onKeyDown={(e) => onTabListKeyDown(e, false)}>
          {sheets.map((m, i) => (
            <button key={m.id} type="button" role="tab" aria-selected={m.id === ds.id} tabIndex={m.id === ds.id ? 0 : -1} className={`qzk-sheet-tab${m.id === ds.id ? " active" : ""}`} title={m.name} onClick={() => activate(m.id)}>
              <span className="qzk-sheet-tab-num">{i + 1}</span>
              <span className="qzk-sheet-tab-name">{m.name}</span>
            </button>
          ))}
        </div>
      )}
      <span role="status" data-matrix-standing={standing?.standing.kind ?? "none"} title={standing?.standing.text} style={{ color: tone, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
        {standing ? standing.standing.text : "Matrix"}
      </span>
      <Button type="button" variant="ghost" size="sm" style={{ flexShrink: 0 }} aria-haspopup="menu" title="Update from the worksheet, X and Y, size, conversions" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.top }); }}>
        <span>Matrix <Icon d={CHEVRON_DOWN} /></span>
      </Button>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={matrixMenuItems(ds.id, standing?.standing ?? null)} help={{ label: "matrices", query: "map operations" }} onClose={() => setMenu(null)} />}
    </div>
  );
}

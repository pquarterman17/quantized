// The window's one legend setting, in the first cell's header: none (the default, so a window nobody touched stays as it was), the first
// cell, or every cell. The legend is the page panels' own (`SpatialPanelLegend`) and the export draws the same (`panelWindowExport`).

import { setPanelWindowLegend, type PanelLegendMode } from "../../store/panelWindowLegend";

export default function PanelLegendSelect({ windowId, value }: { windowId: string; value: PanelLegendMode }) {
  return (
    <select
      className="qz-select qzk-panel-cell-legend"
      aria-label="Legend of this window"
      title="Legend: none, on the first cell, or on every cell (curves are named by their columns)"
      value={value}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setPanelWindowLegend(windowId, e.target.value as PanelLegendMode)}
    >
      <option value="none">Legend: none</option>
      <option value="first">Legend: first cell</option>
      <option value="all">Legend: every cell</option>
    </select>
  );
}

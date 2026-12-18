// The composite `kind:"panel"` window's content (MAIN_PLAN #19 v1): the
// Library quick picks' "Panel: side by side/stacked/grid" render one
// `PanelCell` per dataset in a CSS grid shaped by `lib/panelwindow.
// panelGridShape` (reusing multipanel's sqrt-balanced tiling for "grid");
// "Panel: overlay (separate scales)" renders a single `PanelOverlayWindow` instead. A
// dataset id that no longer resolves (removed since the window opened —
// `store/panels.ts`'s pruning already dropped it from `win.panel.datasetIds`,
// but this guards a stale/mid-render read too) is simply skipped, never
// crashes; an emptied panel shows a placeholder instead of a blank canvas.
//
// Sibling panels join the window-PRIVATE sync group (`lib/panelwindow.
// panelSyncKey`, keyed off this window's own id) so x-zoom/cursor link
// across them by default — but only when every cell plots the same X
// quantity and unit (`panelsShareX`, UX8-C): unrelated panels keep their own
// X ranges — distinct from the cross-WINDOW link groups
// (item 13), which stay XY-plot-only and are irrelevant to a composite
// window (it has no single `linkGroup` of its own in v1).
//
// Drag-to-rearrange follow-up: each PanelCell gets `windowId` + its `index`
// (the cell's RAW position in `win.panel.datasetIds`, found via `ids.
// indexOf` rather than the post-filter `resolved` array's own index) so a
// drag/drop always splices against the actual store array position even if
// a stale id sits between two live cells mid-render (see the file-header
// comment above on why a stale id can transiently survive one render).

import { useMemo } from "react";

import { cellKeys, channelAt } from "../../lib/panelChannelCells";
import { canSplitChannels, isChannelSplit } from "../../lib/panelChannelOption";
import { resolvedCells } from "../../lib/panelCells";
import { panelGridShape, panelsShareX, panelSyncKey } from "../../lib/panelwindow";
import type { PanelLayout, PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import PanelCell from "./PanelCell";
import PanelChannelToggle from "./PanelChannelToggle";
import PanelOverlayWindow from "./PanelOverlayWindow";

export interface PanelPlotWindowProps {
  win: PlotWindow;
  datasets: readonly Dataset[];
}

function PanelEmptyState({ text }: { text: string }) {
  return <div className="qzk-panel-empty">{text}</div>;
}

export default function PanelPlotWindow({ win, datasets }: PanelPlotWindowProps) {
  // each cell with its own settings over the default view (an untouched window: the cells' defaults, nothing else)
  const cells = useMemo(() => resolvedCells(win, datasets), [win.id, win.panel, datasets]); // eslint-disable-line react-hooks/exhaustive-deps -- a window that only moves keeps its cells
  const layout: PanelLayout = win.panel?.layout ?? "grid";
  const ids = win.panel?.datasetIds ?? [];
  // Preserve the picked order; a stale id (dataset removed) is dropped —
  // never renders a broken cell.
  const slots = ids.flatMap((id, i) => {
    const ds = datasets.find((d) => d.id === id);
    return ds ? [{ ds, i }] : [];
  });
  const resolved = slots.map((s) => s.ds);
  const keys = cellKeys(ids); // a sheet may stand for several cells, one per Y channel (lib/panelChannelCells.ts)

  if (resolved.length === 0) {
    return (
      <PanelEmptyState text="No datasets — every dataset in this panel was removed. Close this window or drag a new one in from the Library." />
    );
  }

  if (layout === "overlay") {
    return <PanelOverlayWindow datasets={resolved} />;
  }

  const { rows, cols } = panelGridShape(layout, resolved.length);
  const syncKey = panelsShareX(resolved) ? panelSyncKey(win.id) : undefined;
  const option = isChannelSplit(win.panel) || canSplitChannels(resolved); // the window's "One panel per channel" setting, when there is something to split
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      {option && <PanelChannelToggle windowId={win.id} on={isChannelSplit(win.panel)} />}
    <div
      className="qzk-panel-grid"
      style={{ flex: 1, minHeight: 0, gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
    >
      {slots.map(({ ds, i }, k) => (
        <PanelCell
          key={keys[i]}
          dataset={ds}
          channel={channelAt(win.panel, i)}
          syncKey={syncKey}
          windowId={win.id}
          index={i}
          exportPage={k === 0}
          legend={win.panel?.legend === "all" || (win.panel?.legend === "first" && k === 0)}
          legendMode={win.panel?.legend}
          cell={cells.shown[k] ? { panel: cells.shown[k], key: cells.keys[k], edited: cells.shown[k] !== cells.panels[k] } : undefined}
        />
      ))}
    </div>
    </div>
  );
}

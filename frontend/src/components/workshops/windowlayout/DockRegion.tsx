// One dock slot's windows (WORKSPACE_LAYOUT_PLAN D3): two or more non-plot
// windows on an edge share one cell as tabs (./DockTabs) unless stacked; plot windows stack
// along the edge (left/right top to bottom, bottom left to right) and several
// in the centre share it side by side ("row") or as a grid ("Tile all"). Each
// cell's length is its windows' placement `share`; the splitters between
// neighbours move the boundary (layoutGeometry.resizeShares).

import { Fragment, useRef } from "react";

import { activeTab, tabsOf } from "../../../lib/windowLayout/ops";
import type { Slot, WindowLayoutV1, WindowRef } from "../../../lib/windowLayout/types";
import { applyLayout } from "../../../store/windowLayoutActions";
import DockTabs from "./DockTabs";
import { gridColumns, resizeShares } from "./layoutGeometry";
import LayoutWindowFrame from "./LayoutWindowFrame";
import Splitter from "./Splitter";

export default function DockRegion({
  slot,
  refs,
  layout,
  titleOf,
}: {
  slot: Slot;
  refs: readonly WindowRef[];
  layout: WindowLayoutV1;
  titleOf: (ref: WindowRef) => string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const grid = slot === "centre" && layout.centre === "grid";
  // Left/right stack downwards; the bottom edge and a centre row run across.
  const axis: "x" | "y" = slot === "left" || slot === "right" ? "y" : "x";
  const length = () => {
    const box = boxRef.current?.getBoundingClientRect();
    return (axis === "x" ? box?.width : box?.height) ?? 0;
  };
  // The tabbed windows are ONE cell, where the first of them sits; its front tab stands for it.
  const tabbed = tabsOf(layout, slot).filter((r) => refs.includes(r));
  const front = tabbed.length > 1 ? activeTab(layout, slot) : null;
  const active = front && tabbed.includes(front) ? front : tabbed[0];
  const cells: { ref: WindowRef; members: readonly WindowRef[] }[] = [];
  for (const r of refs) {
    if (tabbed.length < 2 || !tabbed.includes(r)) cells.push({ ref: r, members: [r] });
    else if (r === tabbed[0]) cells.push({ ref: active, members: tabbed });
  }
  const cols = gridColumns(refs.length);
  const shareOf = (r: WindowRef) => layout.placements[r]?.share ?? 1;
  const cellShare = (c: (typeof cells)[number]) => c.members.reduce((sum, r) => sum + shareOf(r), 0);
  // Each cell's flex-grow is its share OF THE WINDOWS SHOWN. A minimized window keeps its share in the layout but is
  // not in `refs`; a lone survivor with share 0.5 then got `flex: 0.5` and filled only half of the slot (acceptance
  // pass 13, U4), because flex-grow below 1 in total leaves the rest of the space empty.
  const total = cells.reduce((sum, c) => sum + cellShare(c), 0) || 1;
  // The previous cell's percentage of the pair's length: the splitter's own value.
  const share = (a: (typeof cells)[number], b: (typeof cells)[number]) => Math.round((cellShare(a) / (cellShare(a) + cellShare(b))) * 100);

  return (
    <div
      ref={boxRef}
      className={`qzk-wl-region qzk-wl-${slot}${grid ? " grid" : ""}`}
      data-slot={slot}
      data-axis={axis}
      style={grid ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}
    >
      {cells.map((cell, i) => {
        const { ref } = cell;
        const before = cells[Math.max(0, i - 1)];
        const prev = before.ref;
        const pct = share(before, cell);
        return (
          <Fragment key={cell.members.length > 1 ? "tabs" : ref}>
            {i > 0 && !grid && (
              <Splitter
                axis={axis}
                label={`Resize ${titleOf(prev)} and ${titleOf(ref)}`}
                value={pct}
                valueText={`${titleOf(prev)} ${pct}%, ${titleOf(ref)} ${100 - pct}%`}
                range={[0, 100]}
                onCommit={(delta) => applyLayout((l) => resizeShares(l, slot, prev, ref, delta, length()))}
              />
            )}
            <div className="qzk-wl-cell" style={grid ? undefined : { flex: `${cellShare(cell) / total} 1 0` }}>
              {cell.members.length > 1
                ? <DockTabs slot={slot} refs={cell.members} active={ref} titleOf={titleOf} />
                : <LayoutWindowFrame refId={ref} slot={slot} title={titleOf(ref)} />}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

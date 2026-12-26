// Drag-to-axis (ORIGIN_GAP_PLAN #49) drop-target shim. Wraps PlotStage's outer
// element: listens for a CHANNEL_DND drag anywhere over the stage (events
// bubble up from any descendant — the uPlot canvas, toolbar, legend — so this
// one listener set is enough, no per-band handlers needed) and shows three
// edge bands (bottom = X, left = Y, right = Y2) while it's in progress, with
// the band under the cursor highlighted. The band overlay is purely visual
// (`pointer-events: none`) so it never intercepts normal plot interaction;
// zone geometry is the pure `resolveAxisZone` (lib/dragaxis.ts) against this
// element's own bounding rect. Dropping decodes the chip payload and hands
// (zone, datasetId, channel) to the caller — this component makes no store
// calls itself, keeping it testable without the store or a real drag gesture
// (jsdom has no native DnD; see the .test file for the synthetic-event +
// getBoundingClientRect-mock pattern).

import { useRef, useState } from "react";

import { COLUMN_DND } from "../Library/dnd";
import { CHANNEL_DND, decodeChannelDrag, resolveAxisZone, type AxisZone } from "../../lib/dragaxis";
import { dropOntoGraph, isLibraryDrag } from "./graphDrop";
import { useDragEndReset } from "./useDragEndReset";
import { onLoadFailure, runLazy } from "../../lib/runLazy";
import { legendDrag } from "../../lib/legendDrag";
import { lazyRegion } from "../../lib/lazyRegion";
import type { AxisGesturesProps } from "./AxisGestures";
import { turnedOf } from "../../lib/uplotOrient";
import { useApp } from "../../store/useApp";
import { editPlotTitle, editTopTitle, topTitleBox } from "../../store/inPlaceTitles";
import { isHtml } from "../../lib/ownDocument";
import Icon from "../primitives/Icon";
import { PLUS } from "../../lib/glyphPaths";

const AxisGestures = lazyRegion(() => import("./AxisGestures"), "Axis gestures");

interface Props {
  className: string;
  /** The plot(s) whose axes take drag / wheel / keyboard gestures. */
  axisPlots?: AxisGesturesProps["plots"];
  /** Inline style passthrough (item 18 — a per-window background override
   *  paints THIS window's plot area a fixed colour, independent of the
   *  `--axes-bg` the CSS class already sets). Omitted/undefined renders no
   *  `style` attribute at all — the default ("theme") path stays
   *  byte-identical to pre-item-18 markup. */
  style?: React.CSSProperties;
  onContextMenu: (e: React.MouseEvent) => void;
  /** Fires once per valid drop with the decoded payload. A drop in the dead
   *  interior (no zone) or a malformed/foreign payload never reaches here. */
  onAxisDrop: (zone: AxisZone, datasetId: string, channel: number) => void;
  children: React.ReactNode;
}

export default function AxisDropZones({ className, style, onContextMenu, onAxisDrop, children, axisPlots }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Nested-element enter/leave counter (the standard DnD pattern): entering
  // any descendant bubbles dragenter to us too, so depth only reaches 0 when
  // the pointer truly leaves the whole stage subtree.
  const [depth, setDepth] = useState(0);
  const [zone, setZone] = useState<AxisZone | null>(null);
  const hasY2 = useApp((s) => (s.y2Keys?.length ?? 0) > 0); // #6: Y2's band opens its dialog only when drawn
  const turned = useApp(turnedOf); // the bands name the axis they sit on

  // Gap audit 3 N1: a Library dataset / book dropped on the graph adds curves.
  const activeId = useApp((s) => s.activeId);
  // Worksheet column header(s): the same bands (bottom = X, left = Y, right = Y2), the plot body adds Y.
  const isColumn = (e: React.DragEvent): boolean => !!activeId && e.dataTransfer.types.includes(COLUMN_DND);
  const isChannelDrag = (e: React.DragEvent): boolean => e.dataTransfer.types.includes(CHANNEL_DND) || isColumn(e);
  const [adding, setAdding] = useState(false);
  // Esc, a drop elsewhere or leaving the window ends the drag without our own dragleave/drop: clear the bands and the add tint.
  useDragEndReset(depth > 0 || adding || zone !== null, () => (setDepth(0), setZone(null), setAdding(false)));
  const isGraphDrop = (e: React.DragEvent): boolean => !!activeId && isLibraryDrag([...e.dataTransfer.types]);

  const zoneAt = (e: React.DragEvent): AxisZone | null => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return null;
    return resolveAxisZone(
      { width: rect.width, height: rect.height },
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
      turned,
    );
  };

  return (
    <div
      ref={ref}
      className={className}
      style={style}
      onContextMenu={onContextMenu}
      // Origin's "double-click an axis" opens the Axis dialog (#6).
      onDoubleClick={(e) => {
        const title = (e.target as Element).closest?.(".u-title"); // the plot title: type it in place
        if (isHtml(title) && !e.altKey) return editPlotTitle(title);
        const root = (e.target as Element).closest?.(".uplot");
        const over = root?.querySelector(".u-over");
        if (!root || !over) return;
        // The hit test is a lazy piece (axisAtPoint.ts, eager-bundle budget);
        // the boxes and point are read now, while the event is current.
        const [o, r, x, y] = [over.getBoundingClientRect(), root.getBoundingClientRect(), e.clientX, e.clientY];
        const top = e.altKey ? null : topTitleBox(root, o, x, y, turned); // the top axis' title: type it in place
        if (top) return editTopTitle(top);
        // With Y3+ (gap audit 4 G11) the right-hand axis hit opens its own settings.
        void runLazy("Loading the axis dialog…", () => import("./axisAtPoint")).then((m) => m.openAxisAt(o, r, x, y, hasY2, root, turned), onLoadFailure);
      }}
      onDragEnter={(e) => {
        if (isGraphDrop(e)) return void (e.preventDefault(), setAdding(true));
        if (!isChannelDrag(e)) return;
        e.preventDefault();
        setDepth((d) => d + 1);
      }}
      onDragOver={(e) => {
        if (isGraphDrop(e)) {
          e.preventDefault();
          e.stopPropagation(); // this stage is the target, not the window around it
          if (!adding) setAdding(true);
          return;
        }
        if (!isChannelDrag(e)) return;
        e.preventDefault(); // required every dragover to keep the drop legal
        const z = legendDrag()?.moving ? null : zoneAt(e); // a legend being moved onto the plot lights no band
        if (isColumn(e)) {
          e.stopPropagation(); // this stage is the target, not the window around it
          if (adding !== (z === null)) setAdding(z === null); // the middle adds as Y: say so
        }
        setZone(z);
      }}
      onDragLeave={(e) => {
        if (adding && !ref.current?.contains(e.relatedTarget as Node | null)) setAdding(false);
        if (!isChannelDrag(e)) return;
        setDepth((d) => Math.max(0, d - 1));
      }}
      onDrop={(e) => {
        if (isGraphDrop(e)) {
          e.preventDefault();
          e.stopPropagation(); // never also rebind the window or open a new one
          setAdding(false);
          return dropOntoGraph(activeId!, e.dataTransfer);
        }
        if (!isChannelDrag(e)) return;
        e.preventDefault();
        const landedZone = zoneAt(e);
        setDepth(0);
        setZone(null);
        setAdding(false);
        if (isColumn(e)) {
          e.stopPropagation(); // never also rebind the window or open a new one
          return dropOntoGraph(activeId!, e.dataTransfer, landedZone);
        }
        if (!landedZone || (e.target as Element).closest?.("[data-qz-row-drop]")) return; // dead interior, or a legend-row reorder (store/legendDragTargets): cancel
        const payload = decodeChannelDrag(e.dataTransfer.getData(CHANNEL_DND));
        if (payload) onAxisDrop(landedZone, payload.datasetId, payload.channel);
      }}
    >
      {children}
      {axisPlots && <AxisGestures plots={axisPlots} />}
      {adding && <div className="qzk-graph-drop-add" aria-hidden="true"><span><Icon d={PLUS} /> Add as curves</span></div>}
      {depth > 0 && (
        <div className="qzk-axis-drop-zones" aria-hidden="true">
          <div className={`qzk-axis-zone x${zone === (turned ? "y" : "x") ? " active" : ""}`} />
          <div className={`qzk-axis-zone y${zone === (turned ? "x" : "y") ? " active" : ""}`} />
          <div className={`qzk-axis-zone y2${turned ? " top" : ""}${zone === "y2" ? " active" : ""}`} />
        </div>
      )}
    </div>
  );
}

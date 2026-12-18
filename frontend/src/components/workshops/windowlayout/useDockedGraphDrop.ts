// A DOCKED plot window as a drop target for graph data, focused or not. A
// floating window's frame (windows/PlotWindowFrame) takes a Library dataset or
// book, worksheet column(s) and OS files anywhere on its plot, whoever has the
// focus; a docked tile only had the focused stage's AxisDropZones, so a drop on
// any other tile did nothing, silently. This gives every docked plot tile the
// same drop and the same "+ Add as curves" tint (the focused tile keeps its
// stage for everything but OS files, which the stage does not take).

import { useState, type DragEvent as ReactDragEvent } from "react";

import type { AxisZone } from "../../../lib/dragaxis";
import { isFileDrag } from "../../../lib/fileDrop";
import type { PlotWindow } from "../../../lib/plotview";
import { useApp } from "../../../store/useApp";
import { COLUMN_DND } from "../../Library/dnd";
import { bandAt, viewTurned } from "../../Stage/AxisZoneBands";
import { dropOntoGraph, isLibraryDrag } from "../../Stage/graphDrop";
import { useDragEndReset } from "../../Stage/useDragEndReset";

/** Drop handlers for the body of the docked plot window `win` (undefined: not one). */
export function useDockedGraphDrop(win: PlotWindow | undefined, focused: boolean) {
  const [adding, setAdding] = useState(false);
  // Worksheet columns over an unfocused tile pick an axis by its edge bands, as on the focused stage (Stage/AxisDropZones).
  const [bands, setBands] = useState<{ zone: AxisZone | null } | null>(null);
  const focusWindow = useApp((s) => s.focusWindow);
  const target = win?.kind === "plot" ? win.datasetId : undefined;
  // The focused stage takes the Library and column drags itself (with its axis bands); files are ours either way.
  const takes = (dt: DataTransfer): boolean => !!target && (isFileDrag(dt) || (!focused && (isLibraryDrag([...dt.types]) || dt.types.includes(COLUMN_DND))));
  useDragEndReset(adding || !!bands, () => (setAdding(false), setBands(null)));
  if (!win || !target) return { adding: false, bands: null, turned: false, props: {} };
  const turned = viewTurned(win.view);
  const zoneOf = (e: ReactDragEvent): AxisZone | null => (e.dataTransfer.types.includes(COLUMN_DND) && !focused ? bandAt(e, e.currentTarget, turned) : null);
  return {
    adding: adding && !bands?.zone, // the middle adds as Y; a band is its own hint
    bands,
    turned,
    props: {
      onDragOver: (e: ReactDragEvent) => {
        if (!takes(e.dataTransfer)) return;
        e.preventDefault(); // required every dragover to keep the drop legal
        if (!adding) setAdding(true);
        if (e.dataTransfer.types.includes(COLUMN_DND) && !focused) {
          const zone = zoneOf(e);
          if (bands?.zone !== zone || !bands) setBands({ zone });
        }
      },
      onDragLeave: (e: ReactDragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setAdding(false);
          setBands(null);
        }
      },
      onDrop: (e: ReactDragEvent) => {
        if (!takes(e.dataTransfer)) return;
        e.preventDefault();
        if (!isFileDrag(e.dataTransfer)) e.stopPropagation(); // a file drop is marked taken instead, so the window-wide handler still hides its overlay
        const zone = zoneOf(e);
        setAdding(false);
        setBands(null);
        if (!focused) focusWindow(win.id); // the graph to add to is this window's
        dropOntoGraph(target, e.dataTransfer, zone, { id: win.id, e: e.nativeEvent });
      },
    },
  };
}

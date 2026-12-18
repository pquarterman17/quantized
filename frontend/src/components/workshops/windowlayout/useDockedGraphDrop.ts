// A DOCKED plot window as a drop target for graph data, focused or not. A
// floating window's frame (windows/PlotWindowFrame) takes a Library dataset or
// book, worksheet column(s) and OS files anywhere on its plot, whoever has the
// focus; a docked tile only had the focused stage's AxisDropZones, so a drop on
// any other tile did nothing, silently. This gives every docked plot tile the
// same drop and the same "+ Add as curves" tint (the focused tile keeps its
// stage for everything but OS files, which the stage does not take).

import { useState, type DragEvent as ReactDragEvent } from "react";

import { isFileDrag } from "../../../lib/fileDrop";
import type { PlotWindow } from "../../../lib/plotview";
import { useApp } from "../../../store/useApp";
import { COLUMN_DND } from "../../Library/dnd";
import { dropOntoGraph, isLibraryDrag } from "../../Stage/graphDrop";
import { useDragEndReset } from "../../Stage/useDragEndReset";

/** Drop handlers for the body of the docked plot window `win` (undefined: not one). */
export function useDockedGraphDrop(win: PlotWindow | undefined, focused: boolean) {
  const [adding, setAdding] = useState(false);
  const focusWindow = useApp((s) => s.focusWindow);
  const target = win?.kind === "plot" ? win.datasetId : undefined;
  // The focused stage takes the Library and column drags itself (with its axis bands); files are ours either way.
  const takes = (dt: DataTransfer): boolean => !!target && (isFileDrag(dt) || (!focused && (isLibraryDrag([...dt.types]) || dt.types.includes(COLUMN_DND))));
  useDragEndReset(adding, () => setAdding(false));
  if (!win || !target) return { adding: false, props: {} };
  return {
    adding,
    props: {
      onDragOver: (e: ReactDragEvent) => {
        if (!takes(e.dataTransfer)) return;
        e.preventDefault(); // required every dragover to keep the drop legal
        if (!adding) setAdding(true);
      },
      onDragLeave: (e: ReactDragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAdding(false);
      },
      onDrop: (e: ReactDragEvent) => {
        if (!takes(e.dataTransfer)) return;
        e.preventDefault();
        if (!isFileDrag(e.dataTransfer)) e.stopPropagation(); // a file drop is marked taken instead, so the window-wide handler still hides its overlay
        setAdding(false);
        if (!focused) focusWindow(win.id); // the graph to add to is this window's
        dropOntoGraph(target, e.dataTransfer, null, { id: win.id, e: e.nativeEvent });
      },
    },
  };
}
